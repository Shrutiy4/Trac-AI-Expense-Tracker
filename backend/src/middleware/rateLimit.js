import { createHash } from 'node:crypto';
import RateLimitBucket from '../models/RateLimitBucket.js';

async function incrementSharedBucket(bucketId, resetAt, expiresAt) {
  try {
    return await RateLimitBucket.findOneAndUpdate(
      { _id: bucketId },
      { $inc: { count: 1 }, $setOnInsert: { resetAt, expiresAt } },
      { returnDocument: 'after', upsert: true, lean: true },
    );
  } catch (error) {
    // Concurrent first requests can race to insert the same deterministic _id.
    // The losing request increments the now-existing document instead.
    if (error?.code !== 11000) throw error;
    const bucket = await RateLimitBucket.findOneAndUpdate(
      { _id: bucketId },
      { $inc: { count: 1 } },
      { returnDocument: 'after', lean: true },
    );
    if (bucket) return bucket;
    throw error;
  }
}

function requestScope(req) {
  const routePath = req.route?.path
    ? String(req.route.path)
    : String(req.path || '').replace(/\/[a-f\d]{24}(?=\/|$)/gi, '/:id');
  return `${req.baseUrl || ''}${routePath}`;
}

export function rateLimit({
  windowMs,
  max,
  key = (req) => req.ip,
  message = 'Too many requests. Please try again later.',
  consume = incrementSharedBucket,
  now = Date.now,
}) {
  if (!Number.isSafeInteger(windowMs) || windowMs < 1 || !Number.isSafeInteger(max) || max < 1) {
    throw new RangeError('Rate-limit windowMs and max must be positive safe integers.');
  }

  return async (req, res, next) => {
    const currentTime = now();
    const identity = String(key(req) || 'unknown').slice(0, 160);
    const windowStart = Math.floor(currentTime / windowMs) * windowMs;
    const resetAt = windowStart + windowMs;
    const bucketId = createHash('sha256')
      .update(`${requestScope(req)}|${windowMs}|${identity}|${windowStart}`)
      .digest('hex');

    let bucket;
    try {
      // Expire at the end of the following window, giving Mongo's TTL monitor
      // time to clean up without affecting the next fixed-window counter.
      bucket = await consume(bucketId, new Date(resetAt), new Date(resetAt + windowMs));
    } catch (error) {
      // Fail closed: if the shared counter cannot be reached, do not bypass a
      // login, upload, or paid-provider quota guard.
      const unavailable = new Error('Shared rate-limit storage is unavailable.');
      unavailable.status = 503;
      unavailable.code = 'RATE_LIMIT_STORE_UNAVAILABLE';
      unavailable.cause = error;
      return next(unavailable);
    }

    res.setHeader('RateLimit-Limit', String(max));
    res.setHeader('RateLimit-Remaining', String(Math.max(0, max - bucket.count)));
    res.setHeader('RateLimit-Reset', String(Math.ceil(resetAt / 1000)));
    if (bucket.count > max) return res.status(429).json({ message });
    return next();
  };
}

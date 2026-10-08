import { randomUUID } from 'node:crypto';
import User from '../models/User.js';
import { logSafeError } from '../utils/safeLogger.js';

// Exceeds Node's default inbound request timeout so a valid bounded upload can
// finish. Expired leases are safely recoverable if a process exits mid-request.
const INGESTION_LEASE_MS = 6 * 60 * 1000;

export async function reserveIngestionLease(req, res, next) {
  const userId = req.user.id;
  const now = new Date();
  const token = randomUUID();
  try {
    await User.updateOne(
      { _id: userId, deletionRequestedAt: null },
      { $pull: { ingestionLeases: { expiresAt: { $lte: now } } } },
    );
    const reserved = await User.updateOne(
      { _id: userId, deletionRequestedAt: null },
      { $push: { ingestionLeases: { token, expiresAt: new Date(now.getTime() + INGESTION_LEASE_MS) } } },
    );
    if (reserved.modifiedCount !== 1) return res.status(410).json({ message: 'This account is being deleted.' });
    req.ingestionLease = { userId, token };
    return next();
  } catch (error) {
    logSafeError('ingestion_lease_reserve_failed', error, req.requestId);
    return res.status(503).json({ message: 'Upload service is temporarily unavailable.' });
  }
}

export async function renewIngestionLease(req) {
  if (!req.ingestionLease) return false;
  const { userId, token } = req.ingestionLease;
  const now = new Date();
  try {
    const renewed = await User.updateOne(
      {
        _id: userId,
        deletionRequestedAt: null,
        ingestionLeases: { $elemMatch: { token, expiresAt: { $gt: now } } },
      },
      { $set: { 'ingestionLeases.$.expiresAt': new Date(now.getTime() + INGESTION_LEASE_MS) } },
    );
    return renewed.modifiedCount === 1;
  } catch (error) {
    logSafeError('ingestion_lease_renew_failed', error, req.requestId);
    throw error;
  }
}

export async function releaseIngestionLease(req) {
  if (!req.ingestionLease) return;
  const { userId, token } = req.ingestionLease;
  req.ingestionLease = null;
  try {
    await User.updateOne({ _id: userId }, { $pull: { ingestionLeases: { token } } });
  } catch (error) {
    logSafeError('ingestion_lease_release_failed', error, req.requestId);
  }
}

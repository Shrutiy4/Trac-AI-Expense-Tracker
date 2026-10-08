import { createHash, createHmac } from 'node:crypto';

function stableValue(value) {
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, stableValue(value[key])]));
  }
  return value;
}

export function hashIdempotencyKey(key) {
  return createHash('sha256').update(String(key)).digest('hex');
}

export function hashRequestBody(body) {
  const secret = process.env.IDEMPOTENCY_SECRET || (process.env.NODE_ENV === 'production'
    ? null
    : process.env.JWT_SECRET || 'development-idempotency-key-not-for-production');
  if (!secret || (process.env.NODE_ENV === 'production' && secret.length < 32)) {
    throw new Error('IDEMPOTENCY_SECRET must contain at least 32 characters in production.');
  }
  return createHmac('sha256', secret).update(JSON.stringify(stableValue(body))).digest('hex');
}

export function isValidIdempotencyKey(key) {
  return typeof key === 'string' && key.length >= 8 && key.length <= 200 && /^[A-Za-z0-9:_-]+$/.test(key);
}

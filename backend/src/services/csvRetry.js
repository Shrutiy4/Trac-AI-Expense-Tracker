const RETRYABLE_MONGO_CODES = new Set([6, 7, 89, 91, 189, 262, 9001, 10107, 11600, 11602, 13435, 13436]);
const RETRYABLE_MONGO_NAMES = new Set([
  'MongoNetworkError',
  'MongoNetworkTimeoutError',
  'MongoServerSelectionError',
  'MongoTimeoutError',
  'MongoNotConnectedError',
  'MongoTopologyClosedError',
  'MongooseServerSelectionError',
]);

export function isRetryableCsvError(error) {
  let current = error;
  for (let depth = 0; current && depth < 5; depth += 1, current = current.cause) {
    if (RETRYABLE_MONGO_NAMES.has(current.name) || RETRYABLE_MONGO_CODES.has(current.code)) return true;
  }
  return false;
}

export function csvRetryDelayMs(attempt, baseMs = 2_000, maxMs = 60_000) {
  return Math.min(maxMs, baseMs * (2 ** Math.max(0, attempt - 1)));
}

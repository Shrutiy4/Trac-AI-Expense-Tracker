const RETRYABLE_STATUSES = new Set([408, 429, 502, 503, 504]);
const RETRYABLE_CODES = new Set(['ECONNABORTED', 'ETIMEDOUT', 'ECONNRESET', 'EAI_AGAIN']);

export const MAX_OPENROUTER_ATTEMPTS = 3;
export const OPENROUTER_TOTAL_BUDGET_MS = 30_000;
export const OPENROUTER_ATTEMPT_TIMEOUT_MS = 15_000;

export function isRetryableOpenRouterError(error) {
  return RETRYABLE_STATUSES.has(error?.response?.status) || RETRYABLE_CODES.has(error?.code);
}

export function openRouterRetryDelayMs(retryNumber, baseMs = 400, maxMs = 2_000) {
  return Math.min(maxMs, baseMs * (2 ** Math.max(0, retryNumber - 1)));
}

import test from 'node:test';
import assert from 'node:assert/strict';
import { isRetryableOpenRouterError, MAX_OPENROUTER_ATTEMPTS, openRouterRetryDelayMs } from '../src/services/aiProviderRetry.js';

test('OpenRouter retries network, timeout, throttling, and transient server errors only', () => {
  for (const code of ['ECONNABORTED', 'ETIMEDOUT', 'ECONNRESET', 'EAI_AGAIN']) assert.equal(isRetryableOpenRouterError({ code }), true);
  for (const status of [408, 429, 502, 503, 504]) assert.equal(isRetryableOpenRouterError({ response: { status } }), true);
  for (const status of [400, 401, 403, 404]) assert.equal(isRetryableOpenRouterError({ response: { status } }), false);
  assert.equal(MAX_OPENROUTER_ATTEMPTS, 3);
});

test('OpenRouter retry delays use bounded exponential backoff', () => {
  assert.equal(openRouterRetryDelayMs(1), 400);
  assert.equal(openRouterRetryDelayMs(2), 800);
  assert.equal(openRouterRetryDelayMs(3), 1600);
  assert.equal(openRouterRetryDelayMs(8), 2000);
});

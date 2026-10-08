import test from 'node:test';
import assert from 'node:assert/strict';
import { csvRetryDelayMs, isRetryableCsvError } from '../src/services/csvRetry.js';

test('CSV retries recognize transient Mongo connectivity and primary transition errors', () => {
  assert.equal(isRetryableCsvError({ name: 'MongoServerSelectionError' }), true);
  assert.equal(isRetryableCsvError({ name: 'MongoServerError', code: 10107 }), true);
  assert.equal(isRetryableCsvError({ name: 'MongooseError', cause: { name: 'MongoNetworkTimeoutError' } }), true);
});

test('CSV retries do not classify validation or duplicate-key failures as transient', () => {
  assert.equal(isRetryableCsvError({ name: 'ValidationError' }), false);
  assert.equal(isRetryableCsvError({ name: 'MongoServerError', code: 11000 }), false);
});

test('CSV retry delay backs off exponentially and caps at one minute', () => {
  assert.equal(csvRetryDelayMs(1), 2_000);
  assert.equal(csvRetryDelayMs(2), 4_000);
  assert.equal(csvRetryDelayMs(10), 60_000);
});

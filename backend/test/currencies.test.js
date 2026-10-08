import test from 'node:test';
import assert from 'node:assert/strict';
import { supportedCurrencyOrFallback } from '../src/utils/currencies.js';

test('currency normalization preserves supported codes and falls back for unsupported OCR values', () => {
  assert.equal(supportedCurrencyOrFallback(' usd '), 'USD');
  assert.equal(supportedCurrencyOrFallback('ZZZ', 'EUR'), 'EUR');
  assert.equal(supportedCurrencyOrFallback('ZZZ', 'invalid'), 'INR');
});

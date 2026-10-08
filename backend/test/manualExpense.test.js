import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareManualExpense } from '../src/services/manualExpense.js';

test('manual expense preparation builds canonical merchant, currency, and fingerprint fields', () => {
  const fields = prepareManualExpense({
    title: 'Lunch at Swiggy', amount: 450, date: new Date('2026-10-06T12:00:00Z'), merchant: 'SWIGGY LTD*ORDER123',
  }, 'user-1', 'INR');
  assert.equal(fields.currency, 'INR');
  assert.equal(fields.inputMode, 'Manual Entry');
  assert.equal(fields.merchant, 'Swiggy');
  assert.equal(fields.normalizedMerchant, 'swiggy');
  assert.match(fields.dedupFingerprint, /^[a-f\d]{64}$/);
});

test('manual expense preparation uses the description when merchant is omitted', () => {
  const fields = prepareManualExpense({ title: 'Metro card top-up', amount: 100, date: new Date('2026-10-06T12:00:00Z') }, 'user-1');
  assert.equal(fields.currency, 'INR');
  assert.equal(fields.merchant, 'Metro Card Top Up');
  assert.equal(fields.normalizedMerchant, 'metro card top up');
});

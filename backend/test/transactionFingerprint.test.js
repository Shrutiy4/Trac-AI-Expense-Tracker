import test from 'node:test';
import assert from 'node:assert/strict';
import { makeTransactionFingerprint } from '../src/utils/transactionFingerprint.js';

const base = { userId: 'user-1', date: new Date('2026-05-10T03:00:00.000Z'), amount: 450, direction: 'DEBIT', currency: 'INR', normalizedMerchant: 'swiggy' };

test('transaction fingerprint is deterministic across case and equivalent time-of-day values', () => {
  const first = makeTransactionFingerprint(base);
  const sameCalendarDay = makeTransactionFingerprint({ ...base, date: new Date('2026-05-10T19:00:00.000Z'), normalizedMerchant: 'SWIGGY' });
  assert.equal(first, sameCalendarDay);
  assert.match(first, /^[a-f\d]{64}$/);
});

test('fingerprint separates user, direction, currency, merchant, amount, and reference identities', () => {
  const reference = makeTransactionFingerprint({ ...base, reference: 'UPI#A-1' });
  for (const changed of [
    { userId: 'user-2' }, { direction: 'CREDIT' }, { currency: 'USD' },
    { normalizedMerchant: 'zomato' }, { amount: 451 }, { reference: 'UPI#A-2' },
  ]) assert.notEqual(makeTransactionFingerprint({ ...base, ...changed }), makeTransactionFingerprint(base));
  assert.notEqual(reference, makeTransactionFingerprint(base));
});

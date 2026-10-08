import test from 'node:test';
import assert from 'node:assert/strict';
import { receiptLeaseSelector, staleReceiptSelector } from '../src/workers/receiptLease.js';

test('receipt completion selector fences updates to the current worker token', () => {
  assert.deepEqual(receiptLeaseSelector('receipt-1', 'lease-a'), {
    _id: 'receipt-1', status: 'PROCESSING', processingToken: 'lease-a',
  });
  assert.notDeepEqual(receiptLeaseSelector('receipt-1', 'lease-a'), receiptLeaseSelector('receipt-1', 'lease-b'));
});

test('receipt stale-claim selector only reclaims processing jobs past the lease age', () => {
  const now = new Date('2026-04-03T12:00:00.000Z');
  assert.deepEqual(staleReceiptSelector(now, 60_000), {
    status: 'PROCESSING', processingStartedAt: { $lt: new Date('2026-04-03T11:59:00.000Z') },
  });
});

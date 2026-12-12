import test from 'node:test';
import assert from 'node:assert/strict';
import { createFutureProviderAdapter } from '../src/services/futureProviderAdapter.js';

test('future provider adapter maps an AA record into the shared normalized contract using trusted owner and source', () => {
  const adapter = createFutureProviderAdapter({
    source: 'ACCOUNT_AGGREGATOR',
    mapRecord: (record) => ({
      userId: record.untrustedOwner,
      source: 'SMS',
      direction: record.type === 'DEBIT' ? 'DEBIT' : 'CREDIT',
      date: record.postedAt,
      amount: record.transactionAmount,
      currency: record.currencyCode,
      description: record.narration,
      reference: record.referenceId,
    }),
  });

  const result = adapter.normalize({
    untrustedOwner: 'attacker-selected-user', type: 'DEBIT', postedAt: '2026-05-10T10:00:00Z',
    transactionAmount: 450, currencyCode: 'INR', narration: 'UPI-SWIGGY-ORDER123', referenceId: 'upi-123',
  }, { userId: 'authenticated-owner' });

  assert.equal(result.userId, 'authenticated-owner');
  assert.equal(result.source, 'ACCOUNT_AGGREGATOR');
  assert.equal(result.direction, 'DEBIT');
  assert.equal(result.normalizedMerchant, 'swiggy');
  assert.match(result.fingerprint, /^[a-f\d]{64}$/);
});

test('future provider adapters accept only AA/SMS source tags and require owner and mapper output', () => {
  assert.throws(() => createFutureProviderAdapter({ source: 'CSV', mapRecord: () => ({}) }), /Only future AA or SMS/);
  const adapter = createFutureProviderAdapter({ source: 'SMS', mapRecord: () => null });
  assert.throws(() => adapter.normalize({}), /authenticated owner/);
  assert.throws(() => adapter.normalize({}, { userId: 'owner' }), /mapper must return/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { hasLikelyTransactionMatch, isLikelyTransactionMatch } from '../src/services/duplicateDetection.js';

const candidate = {
  amount: 450, currency: 'INR', date: new Date('2026-05-10T12:00:00Z'),
  normalizedMerchant: 'swiggy', externalReference: '',
};
const record = {
  amount: 450, currency: 'INR', date: new Date('2026-05-11T08:00:00Z'),
  merchantKey: 'swiggy', reference: '',
};

test('likely matching uses same currency, amount, merchant, and a 24-hour window', () => {
  assert.equal(isLikelyTransactionMatch(candidate, record), true);
  assert.equal(isLikelyTransactionMatch(candidate, { ...record, date: new Date('2026-05-12T13:00:00Z') }), false);
  assert.equal(isLikelyTransactionMatch(candidate, { ...record, currency: 'USD' }), false);
  assert.equal(isLikelyTransactionMatch(candidate, { ...record, amount: 451 }), false);
});

test('matching reference can bridge different merchant strings but conflicting references reject a match', () => {
  const referencedCandidate = { ...candidate, normalizedMerchant: 'merchant a', externalReference: 'UPI-ABC-123' };
  const referencedRecord = { ...record, merchantKey: 'merchant b', reference: 'upi abc 123' };
  assert.equal(isLikelyTransactionMatch(referencedCandidate, referencedRecord), true);
  assert.equal(isLikelyTransactionMatch(referencedCandidate, { ...referencedRecord, reference: 'UPI-XYZ-789' }), false);
});

test('missing merchant and reference do not create weak duplicate candidates', () => {
  assert.equal(isLikelyTransactionMatch({ ...candidate, normalizedMerchant: '' }, { ...record, merchantKey: '' }), false);
});

test('candidate lookup is scoped by owner and bounded by amount, currency, date, and identity', async () => {
  let query;
  const model = {
    find(value) {
      query = value;
      return { select() { return this; }, async lean() { return [candidate]; } };
    },
  };
  assert.equal(await hasLikelyTransactionMatch(model, 'owner-1', record), true);
  assert.equal(query.user, 'owner-1');
  assert.deepEqual(query.currency.$in, ['INR']);
  assert.deepEqual(query.amount.$in, [450]);
  assert.ok(query.date.$gte < record.date && query.date.$lte > record.date);
  assert.deepEqual(query.$or, [{ normalizedMerchant: { $in: ['swiggy'] } }]);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { hashIdempotencyKey, hashRequestBody, isValidIdempotencyKey } from '../src/utils/idempotency.js';
import { validateExpensePayload } from '../src/utils/expenseValidation.js';

test('request hashes are stable across object key order and date serialization', () => {
  assert.equal(hashRequestBody({ amount: 10, title: 'Pay' }), hashRequestBody({ title: 'Pay', amount: 10 }));
  assert.notEqual(hashRequestBody({ amount: 10 }), hashRequestBody({ amount: 11 }));
});

test('production request hashes require an independent secret and do not depend on JWT rotation', () => {
  const previous = { nodeEnv: process.env.NODE_ENV, idempotency: process.env.IDEMPOTENCY_SECRET, jwt: process.env.JWT_SECRET };
  try {
    process.env.NODE_ENV = 'production';
    delete process.env.IDEMPOTENCY_SECRET;
    process.env.JWT_SECRET = 'a'.repeat(40);
    assert.throws(() => hashRequestBody({ amount: 10 }), /IDEMPOTENCY_SECRET/);
    process.env.IDEMPOTENCY_SECRET = 'b'.repeat(40);
    const original = hashRequestBody({ amount: 10 });
    process.env.JWT_SECRET = 'c'.repeat(40);
    assert.equal(hashRequestBody({ amount: 10 }), original);
  } finally {
    if (previous.nodeEnv === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = previous.nodeEnv;
    if (previous.idempotency === undefined) delete process.env.IDEMPOTENCY_SECRET; else process.env.IDEMPOTENCY_SECRET = previous.idempotency;
    if (previous.jwt === undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = previous.jwt;
  }
});

test('idempotency keys are constrained and stored as irreversible hashes', () => {
  assert.equal(isValidIdempotencyKey('form:12345678'), true);
  assert.equal(isValidIdempotencyKey('short'), false);
  assert.equal(isValidIdempotencyKey('bad key with spaces'), false);
  assert.equal(hashIdempotencyKey('secret-key').length, 64);
  assert.notEqual(hashIdempotencyKey('secret-key'), 'secret-key');
});

test('expense validation rejects invalid amounts and trims user-facing fields', () => {
  assert.match(validateExpensePayload({ title: 'Coffee', amount: 0 }).error, /positive/);
  const result = validateExpensePayload({ title: ' Coffee ', amount: '2.456', category: ' Food ' });
  assert.equal(result.fields.title, 'Coffee');
  assert.equal(result.fields.amount, 2.46);
  assert.equal(result.fields.category, 'Food');
});

test('expense updates allow only validated fields and reject empty patches', () => {
  assert.deepEqual(validateExpensePayload({ amount: 12.345, user: 'someone-else', requestHash: 'attack' }, { partial: true }), { fields: { amount: 12.35 } });
  assert.deepEqual(validateExpensePayload({ inputMode: 'Manual Entry' }, { partial: true }), { error: 'Provide at least one supported expense field to update.' });
  assert.equal(validateExpensePayload({ requestHash: 'attack' }, { partial: true }).error, 'Provide at least one supported expense field to update.');
  assert.equal(validateExpensePayload({ title: '' }, { partial: true }).error, 'Title is required and must be 120 characters or fewer.');
});

test('expense creation ignores client-supplied ingestion provenance', () => {
  const result = validateExpensePayload({ title: 'Coffee', amount: 12, inputMode: 'SMS Import', ingestionSource: 'SMS' });
  assert.equal(result.error, undefined);
  assert.equal(result.fields.inputMode, undefined);
  assert.equal(result.fields.ingestionSource, undefined);
});

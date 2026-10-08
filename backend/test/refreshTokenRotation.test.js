import test from 'node:test';
import assert from 'node:assert/strict';
import { revokeFamilyIfPreviouslyUsed, rotateRefreshToken } from '../src/services/refreshTokenRotation.js';

test('successful refresh rotation uses a token-scoped compare-and-swap and retains replay history', async () => {
  let update;
  const RefreshSession = {
    async updateOne(filter, changes) { update = { filter, changes }; return { modifiedCount: 1 }; },
    async findOne() { assert.fail('successful rotation must not perform replay lookup'); },
  };
  const now = new Date('2026-10-07T00:00:00.000Z');
  const nextExpiry = new Date('2026-11-06T00:00:00.000Z');
  const result = await rotateRefreshToken(RefreshSession, { sessionId: 'session-id', tokenHash: 'old-hash', nextTokenHash: 'new-hash', now, nextExpiry });
  assert.deepEqual(result, { rotated: true, reuseDetected: false });
  assert.deepEqual(update.filter, { _id: 'session-id', tokenHash: 'old-hash', revokedAt: null, expiresAt: { $gt: now } });
  assert.equal(update.changes.$set.tokenHash, 'new-hash');
  assert.deepEqual(update.changes.$push.previousHashes, { $each: ['old-hash'], $slice: -10 });
});

test('compare-and-swap miss detects a concurrent replay and revokes the active family', async () => {
  const calls = [];
  const RefreshSession = {
    async updateOne() { return { modifiedCount: 0 }; },
    async findOne(filter) { calls.push(['findOne', filter]); return { familyId: 'session-family' }; },
    async updateMany(filter, update) { calls.push(['updateMany', filter, update]); return { modifiedCount: 1 }; },
  };
  const now = new Date('2026-10-07T00:00:00.000Z');
  const result = await rotateRefreshToken(RefreshSession, { sessionId: 'session-id', tokenHash: 'replayed-hash', nextTokenHash: 'unused-hash', now, nextExpiry: new Date('2026-11-06T00:00:00.000Z') });
  assert.deepEqual(result, { rotated: false, reuseDetected: true });
  assert.deepEqual(calls, [
    ['findOne', { previousHashes: 'replayed-hash' }],
    ['updateMany', { familyId: 'session-family', revokedAt: null }, { $set: { revokedAt: now } }],
  ]);
});

test('a non-replay compare-and-swap miss does not revoke an unrelated session family', async () => {
  let revocations = 0;
  const RefreshSession = {
    async findOne() { return null; },
    async updateMany() { revocations += 1; },
  };
  assert.equal(await revokeFamilyIfPreviouslyUsed(RefreshSession, 'unknown-hash'), false);
  assert.equal(revocations, 0);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyCsvFingerprint } from '../src/utils/csvImportOutcome.js';

test('repeated identical rows within one import count only once as created', () => {
  const seen = new Set();
  assert.equal(classifyCsvFingerprint('fingerprint-1', null, 'import-a', seen), 'NEW');
  assert.equal(classifyCsvFingerprint('fingerprint-1', null, 'import-a', seen), 'DUPLICATE');
});

test('a retry recognizes rows from an earlier attempt and does not relabel them as external duplicates', () => {
  const outcome = classifyCsvFingerprint('fingerprint-1', { sourceImportId: 'import-a', needsReview: true }, 'import-a', new Set());
  assert.equal(outcome, 'REPLAYED_CREATE');
});

test('a matching fingerprint from another import remains a duplicate', () => {
  const outcome = classifyCsvFingerprint('fingerprint-1', { sourceImportId: 'import-b' }, 'import-a', new Set());
  assert.equal(outcome, 'DUPLICATE');
});

test('an unseen fingerprint without an existing record is new', () => {
  assert.equal(classifyCsvFingerprint('fingerprint-1', undefined, 'import-a', new Set()), 'NEW');
});

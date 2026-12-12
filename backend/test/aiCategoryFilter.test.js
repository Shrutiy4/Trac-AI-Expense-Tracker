import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCategoryMatch } from '../src/services/financialFacts.js';

test('specific category matching is case-insensitive, exact, and regex-escaped', () => {
  assert.deepEqual(buildCategoryMatch(' Food '), { category: { $regex: '^Food$', $options: 'i' } });
  assert.deepEqual(buildCategoryMatch('Food.*'), { category: { $regex: '^Food\\.\\*$', $options: 'i' } });
  assert.deepEqual(buildCategoryMatch(''), {});
  assert.deepEqual(buildCategoryMatch(null), {});
});

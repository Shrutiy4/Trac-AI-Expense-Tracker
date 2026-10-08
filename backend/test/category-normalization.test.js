import test from 'node:test';
import assert from 'node:assert/strict';
import { categoryKey, DEFAULT_CATEGORIES } from '../src/utils/categoryNormalization.js';
import { normalizedNameKey } from '../src/utils/nameNormalization.js';
import { backfillNameKey } from '../scripts/lib/backfill-name-key.js';

test('category identity is trimmed, Unicode-normalized, and case-insensitive', () => {
  assert.equal(categoryKey('  FOOD  '), 'food');
  assert.equal(categoryKey('Cafe\u0301'), categoryKey('Café'));
});

test('shared category/group key uses compatibility normalization consistently', () => {
  assert.equal(normalizedNameKey('  ＦＯＯＤ  '), 'food');
  assert.equal(categoryKey('  ＦＯＯＤ  '), normalizedNameKey('FOOD'));
});

test('name-key migration recomputes stale values in bounded batches', async () => {
  const rows = Array.from({ length: 502 }, (_, index) => ({ _id: index, name: ` Label ${index} `, nameKey: 'stale' }));
  rows[0].nameKey = 'label 0';
  const batchSizes = [];
  const collection = {
    find: () => ({ async *[Symbol.asyncIterator]() { yield* rows; } }),
    async bulkWrite(operations, options) { assert.deepEqual(options, { ordered: false }); batchSizes.push(operations.length); return { modifiedCount: operations.length }; },
  };
  assert.equal(await backfillNameKey(collection), 501);
  assert.deepEqual(batchSizes, [500, 1]);
});

test('built-in categories include requested expense classifications without duplicate aliases', () => {
  for (const expected of ['Food', 'Rent', 'Transport', 'Shopping', 'Entertainment', 'Utilities', 'Education', 'Healthcare', 'EMI', 'Other']) assert.ok(DEFAULT_CATEGORIES.includes(expected));
  assert.equal(new Set(DEFAULT_CATEGORIES.map(categoryKey)).size, DEFAULT_CATEGORIES.length);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCategoryComparison } from '../src/services/categoryComparison.js';

test('category comparison returns current shares and year-over-year change from bounded aggregation rows', () => {
  const result = buildCategoryComparison([
    { _id: { year: 2025, category: 'Food' }, amount: 800 },
    { _id: { year: 2026, category: 'Food' }, amount: 1000 },
    { _id: { year: 2025, category: 'Rent' }, amount: 2000 },
    { _id: { year: 2026, category: 'Rent' }, amount: 2500 },
    { _id: { year: 2026, category: 'Travel' }, amount: 500 },
  ], 2026, 'INR');

  assert.equal(result.totalExpense, 4000);
  assert.deepEqual(result.categories.map(({ category }) => category), ['Rent', 'Food', 'Travel']);
  assert.deepEqual(result.categories[0], { category: 'Rent', amount: 2500, previousAmount: 2000, sharePercent: 62.5, changeAmount: 500, changePercent: 25 });
  assert.equal(result.categories[2].sharePercent, 12.5);
  assert.equal(result.categories[2].changePercent, null, 'new categories have no percentage baseline');
});

test('category comparison includes previous-only categories as zero current spending and handles no baseline', () => {
  const result = buildCategoryComparison([
    { _id: { year: 2025, category: 'Health' }, amount: 100 },
  ], 2026, 'USD');

  assert.equal(result.totalExpense, 0);
  assert.deepEqual(result.categories[0], { category: 'Health', amount: 0, previousAmount: 100, sharePercent: 0, changeAmount: -100, changePercent: -100 });
  assert.equal(result.currency, 'USD');
});

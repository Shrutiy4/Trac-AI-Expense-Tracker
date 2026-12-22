import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCategoryBreakdown, classifyBudget } from '../src/services/dashboardFacts.js';

test('budget status is backend-derived, respects currency mismatch, and handles zero budgets', () => {
  assert.equal(classifyBudget(79.99, 100, 'INR', 'INR'), 'ok');
  assert.equal(classifyBudget(80, 100, 'INR', 'INR'), 'warning');
  assert.equal(classifyBudget(100, 100, 'INR', 'INR'), 'over');
  assert.equal(classifyBudget(125, 100, 'INR', 'INR'), 'over');
  assert.equal(classifyBudget(1, 0, 'INR', 'INR'), 'over');
  assert.equal(classifyBudget(0, 0, 'INR', 'INR'), 'ok');
  assert.equal(classifyBudget(100, 100, 'USD', 'INR'), 'currency-mismatch');
  assert.equal(classifyBudget(0, null, null, 'INR'), null);
});

test('category breakdown returns backend total and per-category percentage with cent rounding', () => {
  assert.deepEqual(buildCategoryBreakdown([
    { _id: 'Food', value: 100.005 },
    { _id: 'Rent', value: 50 },
    { _id: null, value: 0.005 },
  ]), {
    total: 150.02,
    categories: [
      { name: 'Food', value: 100.01, sharePercent: 66.66 },
      { name: 'Rent', value: 50, sharePercent: 33.33 },
      { name: 'Uncategorized', value: 0.01, sharePercent: 0.01 },
    ],
  });
  assert.deepEqual(buildCategoryBreakdown([{ name: 'Food', value: 12 }]).categories, [
    { name: 'Food', value: 12, sharePercent: 100 },
  ]);
});

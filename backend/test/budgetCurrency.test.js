import test from 'node:test';
import assert from 'node:assert/strict';
import { getBudgetCurrencyUpdates, resolveBudgetCurrency } from '../src/utils/budgetCurrency.js';

test('legacy budgets are pinned to the currency they had before a preference change', () => {
  assert.deepEqual(getBudgetCurrencyUpdates({ currency: 'USD', weeklyBudget: 300, monthlyBudget: 1000 }), {
    weeklyBudgetCurrency: 'USD', monthlyBudgetCurrency: 'USD',
  });
});

test('existing budget currency is preserved while new preference changes', () => {
  assert.deepEqual(getBudgetCurrencyUpdates({ currency: 'INR', weeklyBudget: 300, weeklyBudgetCurrency: 'USD', monthlyBudget: null }), {});
  assert.equal(resolveBudgetCurrency(300, 'USD', 'INR'), 'USD');
  assert.equal(resolveBudgetCurrency(300, null, 'INR'), 'INR');
  assert.equal(resolveBudgetCurrency(null, 'USD', 'INR'), null);
  assert.equal(resolveBudgetCurrency(0, null, null), 'INR');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateGoalAffordability, calculateHistoricalSavings } from '../src/utils/goalAffordability.js';

test('goal affordability uses three full months and calculates the scenario in backend facts', () => {
  const historical = calculateHistoricalSavings([
    { income: 5000, expenses: 3500, incomeCount: 1, expenseCount: 3 },
    { income: 5000, expenses: 3500, incomeCount: 1, expenseCount: 3 },
    { income: 5000, expenses: 3500, incomeCount: 1, expenseCount: 3 },
  ]);
  const result = calculateGoalAffordability({ targetAmount: 80000, savedAmount: 30000, currency: 'INR' }, historical, 6, 'INR');
  assert.equal(historical.averageMonthlyNetSavings, 1500);
  assert.equal(historical.historicalSavingsRatePercent, 30);
  assert.equal(result.projectedBalance, 39000);
  assert.equal(result.projectedShortfall, 41000);
  assert.equal(result.assessment, 'BELOW_HISTORICAL_PACE');
  assert.match(result.assumption, /not a guarantee/);
});

test('goal affordability refuses cross-currency and empty-history projections', () => {
  const history = calculateHistoricalSavings([{ income: 0, expenses: 0, incomeCount: 0, expenseCount: 0 }]);
  assert.equal(calculateGoalAffordability({ targetAmount: 100, savedAmount: 0, currency: 'USD' }, history, 6, 'INR').assessment, 'CURRENCY_MISMATCH');
  assert.equal(calculateGoalAffordability({ targetAmount: 100, savedAmount: 0, currency: 'INR' }, history, 6, 'INR').assessment, 'INSUFFICIENT_HISTORY');
});

test('one unrecorded comparison month prevents treating missing data as zero activity', () => {
  const history = calculateHistoricalSavings([
    { income: 10000, expenses: 2000, incomeCount: 1, expenseCount: 1 },
    { income: 10000, expenses: 2000, incomeCount: 1, expenseCount: 1 },
    { income: 0, expenses: 0, incomeCount: 0, expenseCount: 0 },
  ]);
  assert.equal(history.averageMonthlyNetSavings, null);
  assert.equal(calculateGoalAffordability({ targetAmount: 1000, savedAmount: 0, currency: 'INR' }, history, 6, 'INR').assessment, 'INSUFFICIENT_HISTORY');
});

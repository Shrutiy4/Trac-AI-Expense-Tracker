import test from 'node:test';
import assert from 'node:assert/strict';
import { buildAnnualCashFlow } from '../src/services/annualAnalytics.js';

test('annual cash flow returns 12 bounded monthly buckets and deterministic totals', () => {
  const report = buildAnnualCashFlow(
    [{ _id: 1, total: 12.34 }, { _id: 1, total: 1.66 }, { _id: 3, total: 125 }],
    [{ _id: 1, total: 100 }, { _id: 2, total: 50 }],
    2026,
    'INR',
  );
  assert.equal(report.months.length, 12);
  assert.deepEqual(report.months[0], { month: 'Jan', monthNumber: 1, income: 100, expenses: 14, netSavings: 86, savingsRatePercent: 86 });
  assert.equal(report.months[1].netSavings, 50);
  assert.equal(report.months[2].netSavings, -125);
  assert.deepEqual(report.totals, { income: 150, expenses: 139, netSavings: 11, savingsRatePercent: 7.33 });
});

test('annual cash flow represents months without transactions and zero-income savings rate clearly', () => {
  const report = buildAnnualCashFlow([{ _id: 4, total: 20 }], [], 2025, 'USD');
  assert.equal(report.months[0].income, 0);
  assert.equal(report.months[0].savingsRatePercent, null);
  assert.equal(report.months[3].netSavings, -20);
  assert.equal(report.totals.savingsRatePercent, null);
});

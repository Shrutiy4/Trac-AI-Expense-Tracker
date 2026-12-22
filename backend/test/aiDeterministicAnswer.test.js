import test from 'node:test';
import assert from 'node:assert/strict';
import { deterministicFinancialAnswer } from '../src/services/aiDeterministicAnswer.js';

const facts = {
  currency: 'INR',
  period: { currentMonth: '2026-10', previousMonth: '2026-09' },
  currentMonth: { income: 5000, expenses: 3000, netSavings: 2000, savingsRatePercent: 40 },
  previousMonth: { income: 1000, expenses: 400, netSavings: 600 },
};

test('current and previous month spend/income/net questions use the matching backend summary', () => {
  assert.equal(deterministicFinancialAnswer('How much did I spend this month?', facts), 'You recorded 3000.00 INR in expenses for 2026-10.');
  assert.equal(deterministicFinancialAnswer('How much did I spend last month?', facts), 'You recorded 400.00 INR in expenses for 2026-09.');
  assert.equal(deterministicFinancialAnswer('What was my income for the previous month?', facts), 'You recorded 1000.00 INR in income for 2026-09.');
  assert.equal(deterministicFinancialAnswer('How much net savings did I have last month?', facts), 'Your recorded net savings for 2026-09 are 600.00 INR (60% of recorded income).');
});

test('zero-income net savings avoid a misleading percentage', () => {
  const zeroIncome = { ...facts, previousMonth: { income: 0, expenses: 100, netSavings: -100 } };
  assert.equal(deterministicFinancialAnswer('How much did I save last month?', zeroIncome), 'Your recorded net savings for 2026-09 are -100.00 INR.');
});

test('income and expense comparison reports verified amounts without an invented rate change', () => {
  assert.equal(deterministicFinancialAnswer('Compare my income and expenses this month.', facts),
    'For 2026-10, you recorded 5000.00 INR in income and 3000.00 INR in expenses. Your net savings were 2000.00 INR.');
  assert.equal(deterministicFinancialAnswer('Compare my income and expenses last month.', facts),
    'For 2026-09, you recorded 1000.00 INR in income and 400.00 INR in expenses. Your net savings were 600.00 INR.');
});

test('unsupported questions never receive a deterministic answer', () => {
  assert.equal(deterministicFinancialAnswer('How much did I spend in May?', facts), null);
  assert.equal(deterministicFinancialAnswer('How much did I spend this month and last month?', facts), null);
});

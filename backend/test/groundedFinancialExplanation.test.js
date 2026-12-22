import test from 'node:test';
import assert from 'node:assert/strict';
import { financialExplanationOptions, matchesFinancialExplanation } from '../src/services/groundedFinancialExplanation.js';

const facts = { name: 'get_monthly_summary', result: {
  currency: 'INR', period: { currentMonth: '2026-12', previousMonth: '2026-11' },
  currentMonth: { income: 5000, expenses: 1200, netSavings: 3800 },
  previousMonth: { income: 4000, expenses: 960, netSavings: 3040 },
} };

test('monthly comparison sentences use backend directions and equal savings rates', () => {
  const options = financialExplanationOptions(facts);
  assert.equal(options[3], 'Recorded savings rate was unchanged between 2026-11 and 2026-12.');
  assert.equal(matchesFinancialExplanation(options[3], options), true);
  for (const claim of [
    'Recorded savings rate was higher in 2026-12 than in 2026-11.',
    'Recorded expenses were lower in 2026-12 than in 2026-11.',
    'Recorded income was higher in 2026-12 than in 2026-11. You should invest all your savings.',
    'Recorded income was higher in 2027-01 than in 2026-11.',
    'Your spending at Example Cafe increased.',
  ]) assert.equal(matchesFinancialExplanation(claim, options), false);
  assert.equal(matchesFinancialExplanation(options.slice(0, 2).join(' '), options), true);
});

test('incomplete facts and zero income do not imply a savings rate', () => {
  assert.deepEqual(financialExplanationOptions({ name: 'get_top_expenses', result: {} }), []);
  assert.deepEqual(financialExplanationOptions({ ...facts, result: {} }), []);
  const options = financialExplanationOptions({ ...facts, result: { ...facts.result,
    previousMonth: { income: 0, expenses: 10, netSavings: -10 } } });
  assert.equal(options.length, 3);
});

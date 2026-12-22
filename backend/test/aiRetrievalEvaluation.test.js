import test from 'node:test';
import assert from 'node:assert/strict';
import { createAISuggestionsController } from '../src/controllers/aiController.js';
import { selectFinancialTool } from '../src/services/aiIntent.js';

const cases = [
  ['How much did I spend on small purchases under 200 this month?', 'get_consumption_insights'],
  ['What are my top merchants in the last 6 months?', 'get_consumption_insights'],
  ['How has my spending frequency changed?', 'get_consumption_insights'],
  ['Show my recurring payments over the last three months', 'get_consumption_insights'],
  ['What are my biggest expenses this month?', 'get_top_expenses'],
  ['Where am I overspending?', 'get_category_spending'],
  ['Can I afford my laptop goal in six months?', 'get_goal_progress'],
  ['Why did my spending increase this month?', 'get_monthly_summary'],
  ['How much did I spend last year?', null],
];

test('reference question set selects the expected financial tool', () => {
  for (const [question, expected] of cases) {
    assert.equal(selectFinancialTool(question)?.name || null, expected, question);
  }
});

test('controller returns retrieved facts and fallback when provider is unavailable', async () => {
  const facts = { currency: 'INR', currentMonth: { income: 1000, expenses: 250, netSavings: 750 } };
  let called;
  const handler = createAISuggestionsController({
    getApiKey: () => '',
    runFinancialTool: async (...args) => { called = args; return facts; },
  });
  const response = { status() { return this; }, json(body) { this.body = body; return this; } };
  await handler({ body: { question: 'Why did my spending increase this month?' }, user: { id: 'fixture-owner' } }, response);
  assert.equal(called[0], 'get_monthly_summary');
  assert.equal(called[2], 'fixture-owner');
  assert.deepEqual(response.body.facts[0].result, facts);
  assert.equal(response.body.source, 'deterministic-fallback');
});

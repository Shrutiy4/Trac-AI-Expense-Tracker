import test from 'node:test';
import assert from 'node:assert/strict';
import { consumptionRequest, selectFinancialTool, unsupportedPersonalDataRequest } from '../src/services/aiIntent.js';
import { validateFinancialToolArguments } from '../src/services/aiToolContracts.js';

test('consumption questions select shared analytics with bounded periods and thresholds', () => {
  for (const [question, args] of [
    ['How much did I spend on small purchases under 200 this month?', { period: 'month_to_date', threshold: 200 }],
    ['What are my top merchants in the last 6 months?', { period: 'last_6_months' }],
    ['Show my recurring payments over the last three months', { period: 'last_3_months' }],
    ['How has my spending frequency changed?', { period: 'last_6_months' }],
  ]) {
    assert.deepEqual(selectFinancialTool(question), { name: 'get_consumption_insights', args });
    assert.equal(unsupportedPersonalDataRequest(question), false);
  }
});

test('unsupported periods and general questions do not select consumption facts', () => {
  assert.equal(consumptionRequest('Show my spending patterns last year'), null);
  assert.equal(consumptionRequest('Show my spending patterns over the last 12 months'), null);
  assert.equal(consumptionRequest('What is a recurring expense?'), null);
  assert.equal(validateFinancialToolArguments('get_consumption_insights', { period: 'custom' }), false);
});

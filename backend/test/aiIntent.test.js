import test from 'node:test';
import assert from 'node:assert/strict';
import { deterministicCategoryRequest, deterministicQuestionKind, isGeneralFinanceEducationQuestion, requestedMonthlyPeriod, selectFinancialTool, unsupportedPersonalDataRequest, validateFinancialToolSelection } from '../src/services/aiIntent.js';
import { validateFinancialToolArguments } from '../src/services/aiToolContracts.js';

test('deterministic financial answers require an explicit current-month period', () => {
  assert.equal(deterministicQuestionKind('How much did I spend this month?'), 'expenses');
  assert.equal(deterministicQuestionKind('What are my biggest expenses this month?'), null);
  assert.equal(deterministicQuestionKind('How much did I spend on food this month?'), null);
  assert.equal(deterministicQuestionKind('How much did I spend last month?'), 'expenses');
  assert.equal(deterministicQuestionKind('What was my total spending last month?'), 'expenses');
  assert.equal(deterministicQuestionKind('What was my income for the previous month?'), 'income');
  assert.equal(deterministicQuestionKind('How much net savings did I have last month?'), 'net-savings');
  assert.equal(deterministicQuestionKind('What was my income for the current month?'), 'income');
  assert.equal(deterministicQuestionKind('What was my saving rate last month?'), 'net-savings');
  assert.equal(deterministicQuestionKind('Am I saving well this month?'), 'net-savings');
  assert.equal(deterministicQuestionKind('How much should I save this month?'), null);
  assert.equal(deterministicQuestionKind('How much did I spend and earn this month?'), null);
  assert.equal(deterministicQuestionKind('How much did a typical family spend this month?'), null);
  assert.equal(deterministicQuestionKind('How much did I save this month?'), 'net-savings');
  assert.equal(deterministicQuestionKind('How much did I spend last year?'), null);
  assert.equal(deterministicQuestionKind('What is my net savings?'), null);
  assert.equal(requestedMonthlyPeriod('How much did I spend this month?'), 'current');
  assert.equal(requestedMonthlyPeriod('How much did I spend last month?'), 'previous');
  assert.equal(requestedMonthlyPeriod('Compare this month with last month'), null);
});

test('only clearly educational non-personal questions can be answered without financial tools', () => {
  assert.equal(isGeneralFinanceEducationQuestion('What is compound interest?'), true);
  assert.equal(isGeneralFinanceEducationQuestion('Explain how budgeting works.'), true);
  assert.equal(isGeneralFinanceEducationQuestion('Can I afford my laptop goal?'), false);
  assert.equal(isGeneralFinanceEducationQuestion('What is my savings rate?'), false);
});

test('specific current and previous month category totals are recognized as deterministic questions', () => {
  assert.deepEqual(deterministicCategoryRequest('How much did I spend on food this month?'), { category: 'food', period: 'current' });
  assert.deepEqual(deterministicCategoryRequest('What was my spending on Rent last month?'), { category: 'Rent', period: 'previous' });
  assert.deepEqual(deterministicCategoryRequest('How much did I spend on food in May?'), null);
  assert.deepEqual(deterministicCategoryRequest('Show me my Food expenses this month'), null);
  assert.deepEqual(deterministicCategoryRequest(`How much did I spend on ${'x'.repeat(51)} this month?`), null);
});

test('financial tool selection permits only known tools with constrained arguments', () => {
  assert.equal(validateFinancialToolSelection('get_monthly_summary', {}), true);
  assert.equal(validateFinancialToolSelection('get_top_expenses', {}), true);
  assert.equal(validateFinancialToolSelection('get_top_expenses', { userId: 'someone-else' }), false);
  assert.equal(validateFinancialToolSelection('get_category_spending', { category: 'Food' }), true);
  assert.equal(validateFinancialToolSelection('get_category_spending', { category: { $ne: null } }), false);
  assert.equal(validateFinancialToolSelection('get_category_spending', { category: 'x'.repeat(51) }), false);
  assert.equal(validateFinancialToolSelection('get_category_spending', { userId: 'someone-else' }), false);
  assert.equal(validateFinancialToolSelection('find_transactions', {}), false);
  assert.equal(validateFinancialToolSelection('get_monthly_summary', { userId: 'someone-else' }), false);
  assert.equal(validateFinancialToolSelection('get_goal_progress', []), false);
  assert.equal(validateFinancialToolSelection('get_goal_progress', null), false);
});

test('category tool arguments accepted by model selection are also executable', () => {
  assert.equal(validateFinancialToolSelection('get_category_spending', { category: 'Food' }), true);
  assert.equal(validateFinancialToolArguments('get_category_spending', { category: 'Food' }), true);
  assert.equal(validateFinancialToolArguments('get_category_spending', {}), true);
  assert.equal(validateFinancialToolArguments('get_category_spending', { category: ' ' }), false);
  assert.equal(validateFinancialToolArguments('get_category_spending', { category: 'x'.repeat(51) }), false);
  assert.equal(validateFinancialToolArguments('get_category_spending', { userId: 'another-user' }), false);
});

test('goal tool accepts only a bounded optional horizon and rejects identity or query arguments', () => {
  assert.equal(validateFinancialToolSelection('get_goal_progress', {}), true);
  assert.equal(validateFinancialToolSelection('get_goal_progress', { horizonMonths: 6 }), true);
  assert.equal(validateFinancialToolSelection('get_goal_progress', { goalTitle: 'Laptop', horizonMonths: 6 }), true);
  assert.equal(validateFinancialToolSelection('get_goal_progress', { horizonMonths: 0 }), false);
  assert.equal(validateFinancialToolSelection('get_goal_progress', { horizonMonths: 61 }), false);
  assert.equal(validateFinancialToolSelection('get_goal_progress', { goalTitle: 'x'.repeat(81) }), false);
  assert.equal(validateFinancialToolSelection('get_goal_progress', { userId: 'another-user' }), false);
});

test('backend intent maps supported questions to bounded financial tools without provider tool-calling', () => {
  assert.deepEqual(selectFinancialTool('Why did my spending increase this month?'), { name: 'get_monthly_summary', args: {} });
  assert.deepEqual(selectFinancialTool('Where am I overspending?'), { name: 'get_category_spending', args: {} });
  assert.deepEqual(selectFinancialTool('What are my biggest expenses this month?'), { name: 'get_top_expenses', args: {} });
  assert.deepEqual(selectFinancialTool('Can I afford my laptop goal in six months?'), {
    name: 'get_goal_progress', args: { goalTitle: 'laptop', horizonMonths: 6 },
  });
  assert.equal(selectFinancialTool('How much did I spend last year?'), null);
  assert.equal(selectFinancialTool('Tell me a joke.'), null);
});

test('AI refuses personal queries that need unavailable transaction search or periods', () => {
  assert.equal(unsupportedPersonalDataRequest('Show my top expenses this month'), false);
  assert.equal(unsupportedPersonalDataRequest('What are my biggest expenses?'), false);
  assert.equal(unsupportedPersonalDataRequest('List my transactions with merchants'), true);
  assert.equal(unsupportedPersonalDataRequest('What were my subscriptions last year?'), true);
  assert.equal(unsupportedPersonalDataRequest('How much did I spend in May?'), false);
  assert.equal(unsupportedPersonalDataRequest('What did I buy in May?'), true);
  assert.equal(unsupportedPersonalDataRequest('What was my income for March 2025?'), true);
  assert.equal(unsupportedPersonalDataRequest('How much did I spend in 2024?'), true);
  assert.equal(unsupportedPersonalDataRequest('How much did I spend in the past month?'), true);
  assert.equal(unsupportedPersonalDataRequest('What did I buy last week?'), true);
  assert.equal(unsupportedPersonalDataRequest('How much did I spend between 05/01 and 05/15?'), true);
  assert.equal(unsupportedPersonalDataRequest('What is a recurring expense?'), false);
  assert.equal(unsupportedPersonalDataRequest('What is the month of May?'), false);
  assert.equal(unsupportedPersonalDataRequest('How much did I spend this month?'), false);
  assert.equal(deterministicQuestionKind('How much did I spend this month in 2025?'), null);
});

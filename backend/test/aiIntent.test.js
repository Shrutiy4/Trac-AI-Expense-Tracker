import test from 'node:test';
import assert from 'node:assert/strict';
import { deterministicQuestionKind, isGeneralFinanceEducationQuestion, requestedMonthlyPeriod, unsupportedPersonalDataRequest, validateFinancialToolSelection } from '../src/services/aiIntent.js';

test('deterministic financial answers require an explicit current-month period', () => {
  assert.equal(deterministicQuestionKind('How much did I spend this month?'), 'expenses');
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

test('financial tool selection permits only known tools with empty arguments', () => {
  assert.equal(validateFinancialToolSelection('get_monthly_summary', {}), true);
  assert.equal(validateFinancialToolSelection('find_transactions', {}), false);
  assert.equal(validateFinancialToolSelection('get_monthly_summary', { userId: 'someone-else' }), false);
  assert.equal(validateFinancialToolSelection('get_goal_progress', []), false);
  assert.equal(validateFinancialToolSelection('get_goal_progress', null), false);
});

test('goal tool accepts only a bounded optional horizon and rejects identity or query arguments', () => {
  assert.equal(validateFinancialToolSelection('get_goal_progress', {}), true);
  assert.equal(validateFinancialToolSelection('get_goal_progress', { horizonMonths: 6 }), true);
  assert.equal(validateFinancialToolSelection('get_goal_progress', { horizonMonths: 0 }), false);
  assert.equal(validateFinancialToolSelection('get_goal_progress', { horizonMonths: 61 }), false);
  assert.equal(validateFinancialToolSelection('get_goal_progress', { userId: 'another-user' }), false);
});

test('AI refuses personal queries that need unavailable transaction search or periods', () => {
  assert.equal(unsupportedPersonalDataRequest('Show my top expenses this month'), true);
  assert.equal(unsupportedPersonalDataRequest('What were my subscriptions last year?'), true);
  assert.equal(unsupportedPersonalDataRequest('How much did I spend in May?'), true);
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

import test from 'node:test';
import assert from 'node:assert/strict';
import { executeFinancialTool } from '../src/services/aiFinancialTools.js';

test('category tool forwards only the bounded category and authenticated owner to analytics', async () => {
  const calls = [];
  const result = await executeFinancialTool('get_category_spending', { category: '  Food  ' }, 'authenticated-user', 'Asia/Kolkata', {
    getMonthlyFacts: async (...args) => {
      calls.push(args);
      return { currency: 'INR', period: '2026-10', categorySpending: [{ category: 'Food', currentMonth: 800, previousMonth: 600, change: 200 }] };
    },
  });

  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], 'authenticated-user');
  assert.deepEqual(calls[0][2], { include: ['categories'], category: 'Food', timeZone: 'Asia/Kolkata' });
  assert.deepEqual(result, { currency: 'INR', period: '2026-10', categories: [{ category: 'Food', currentMonth: 800, previousMonth: 600, change: 200 }] });
});

test('financial tool execution rejects model-supplied identity and query arguments before accessing facts', async () => {
  let called = false;
  await assert.rejects(
    executeFinancialTool('get_category_spending', { category: 'Food', userId: 'other-user' }, 'authenticated-user', 'UTC', {
      getMonthlyFacts: async () => { called = true; return {}; },
    }),
    /arguments are not supported/,
  );
  assert.equal(called, false);
});

test('goal tool forwards a bounded title phrase and horizon to owner-scoped facts', async () => {
  const calls = [];
  const result = await executeFinancialTool('get_goal_progress', { goalTitle: 'Laptop', horizonMonths: 6 }, 'authenticated-user', 'Asia/Kolkata', {
    getMonthlyFacts: async (...args) => {
      calls.push(args);
      return { period: { currentMonth: '2026-10' }, historicalSavings: { available: false }, activeGoals: [] };
    },
  });
  assert.equal(calls[0][0], 'authenticated-user');
  assert.deepEqual(calls[0][2], { include: ['summary', 'goals', 'history'], goalTitle: 'Laptop', timeZone: 'Asia/Kolkata' });
  assert.deepEqual(result.goals, []);
});

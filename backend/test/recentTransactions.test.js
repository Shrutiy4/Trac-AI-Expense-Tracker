import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeRecentTransactions } from '../src/services/recentTransactions.js';

test('recent dashboard activity merges both record types in descending date order', () => {
  const expenses = [{ _id: 'expense-1', title: 'Coffee', category: 'Food', amount: 5, date: '2026-05-03T10:00:00Z' }];
  const incomes = [{ _id: 'income-1', title: 'Pay', source: 'Salary', amount: 100, date: '2026-05-04T10:00:00Z' }];

  assert.deepEqual(mergeRecentTransactions(expenses, incomes, 'INR').map(({ id, kind }) => ({ id, kind })), [
    { id: 'income-1', kind: 'income' },
    { id: 'expense-1', kind: 'expense' },
  ]);
});

test('recent dashboard activity applies the bounded limit and safe field defaults', () => {
  const records = Array.from({ length: 8 }, (_, index) => ({
    _id: `income-${index}`,
    title: 'Income',
    amount: 10,
    date: new Date(Date.UTC(2026, 4, index + 1)),
  }));

  const result = mergeRecentTransactions([], records, 'INR');
  assert.equal(result.length, 6);
  assert.equal(result[0].currency, 'INR');
  assert.equal(result[0].category, 'Income');
  assert.equal(result[0].ingestionSource, 'MANUAL');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTopExpensesPipeline } from '../src/services/aiFinancialTools.js';

test('top-expense query scopes by owner, preferred currency, and a half-open month then returns only five rows', () => {
  const userId = 'authenticated-user-id';
  const start = new Date('2026-10-01T00:00:00.000Z');
  const endExclusive = new Date('2026-11-01T00:00:00.000Z');
  assert.deepEqual(buildTopExpensesPipeline(userId, 'INR', start, endExclusive), [
    { $match: { user: userId, currency: 'INR', date: { $gte: start, $lt: endExclusive } } },
    { $sort: { amount: -1, date: -1, _id: 1 } },
    { $limit: 5 },
    { $project: { _id: 1, title: 1, merchant: 1, category: 1, amount: 1, date: 1, currency: 1 } },
  ]);
});

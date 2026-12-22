import test from 'node:test';
import assert from 'node:assert/strict';
import { notificationCandidates } from '../src/services/spendingNotifications.js';

test('spending notifications require evidence and have stable monthly deduplication keys', () => {
  const report = {
    period: { currency: 'INR', start: '2026-12-01' },
    smallSpending: { threshold: 200, transactionCount: 10, totalAmount: 1100 },
    coverage: { analysisEligible: true },
    categoryChanges: [
      { category: 'Food', transactionCount: 5, comparisonTransactionCount: 4, changePercent: 25, changeAmount: 200 },
      { category: 'Other', transactionCount: 1, comparisonTransactionCount: 1, changePercent: 90, changeAmount: 200 },
    ],
    recurringCandidates: { items: [] },
  };
  const candidates = notificationCandidates(report);
  assert.deepEqual(candidates.map((item) => item.type), ['SMALL_SPEND', 'CATEGORY_GROWTH']);
  assert.deepEqual(candidates.map((item) => item.key), notificationCandidates(report).map((item) => item.key));
  report.period.start = '2027-01-01';
  assert.notEqual(candidates[0].key, notificationCandidates(report)[0].key);
});

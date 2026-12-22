import test from 'node:test';
import assert from 'node:assert/strict';
import { buildConsumptionAnalytics, getConsumptionAnalytics, resolveConsumptionRequest } from '../src/services/consumptionAnalytics.js';

const now = new Date('2026-12-12T08:00:00.000Z');

test('resolves six completed calendar months and an equal prior comparison in the account timezone', () => {
  const request = resolveConsumptionRequest({}, { now, timeZone: 'Asia/Kolkata', defaultCurrency: 'INR' });
  assert.equal(request.period, 'last_6_months');
  assert.equal(request.dates.start, '2026-06-01');
  assert.equal(request.dates.end, '2026-11-30');
  assert.equal(request.dates.comparisonStart, '2025-12-01');
  assert.equal(request.dates.comparisonEnd, '2026-05-31');
  assert.equal(request.currency, 'INR');
  assert.equal(request.threshold, 200);
});

test('month-to-date compares equal elapsed calendar days and clamps short prior months', () => {
  const request = resolveConsumptionRequest({ period: 'month_to_date' }, { now: new Date('2026-03-31T12:00:00Z'), timeZone: 'UTC' });
  assert.equal(request.dates.start, '2026-03-01');
  assert.equal(request.dates.end, '2026-03-31');
  assert.equal(request.dates.comparisonStart, '2026-02-01');
  assert.equal(request.dates.comparisonEnd, '2026-02-28');
});

test('rejects malformed periods, currencies, thresholds, and incomplete or oversized custom ranges', () => {
  assert.ok(resolveConsumptionRequest({ period: 'all_time' }).error);
  assert.ok(resolveConsumptionRequest({ currency: 'XXX' }).error);
  assert.ok(resolveConsumptionRequest({ smallSpendThreshold: '0' }).error);
  assert.ok(resolveConsumptionRequest({ smallSpendThreshold: '1.234' }).error);
  assert.ok(resolveConsumptionRequest({ period: 'custom', from: '2026-02-30', to: '2026-03-01' }).error);
  assert.ok(resolveConsumptionRequest({ period: 'custom', from: '2026-01-01', to: '2026-01-01' }).error === undefined);
  assert.ok(resolveConsumptionRequest({ period: 'custom', from: '2024-01-01', to: '2025-01-02' }).error);
});

test('builds currency-scoped verified facts with observed-record coverage and defined zero-baseline behavior', () => {
  const request = resolveConsumptionRequest({}, { now, timeZone: 'UTC', defaultCurrency: 'USD' });
  const response = buildConsumptionAnalytics({
    totals: [{ _id: 'current', amount: 800, transactionCount: 4 }, { _id: 'comparison', amount: 500, transactionCount: 2 }],
    small: [{ _id: 'current', amount: 150, transactionCount: 2 }],
    categories: [
      { _id: { period: 'current', category: 'Food' }, amount: 800, transactionCount: 4 },
      { _id: { period: 'comparison', category: 'Food' }, amount: 500, transactionCount: 2 },
      { _id: { period: 'current', category: 'New' }, amount: 0, transactionCount: 0 },
    ],
    merchants: [{ _id: { merchant: 'Example Cafe', normalizedMerchant: 'example cafe' }, amount: 400, transactionCount: 2 }],
    monthCounts: [{ _id: { period: 'current', month: '2026-11' }, transactionCount: 4 }, { _id: { period: 'comparison', month: '2026-05' }, transactionCount: 2 }],
  }, [], request);
  assert.equal(response.period.currency, 'USD');
  assert.deepEqual(response.smallSpending, {
    threshold: 200, currency: 'USD', transactionCount: 2, totalAmount: 150, averageAmount: 75,
    comparison: { totalAmount: 0, transactionCount: 0 },
    calculation: 'expenses with amount less than or equal to the selected threshold, grouped by transaction date',
  });
  assert.equal(response.categoryChanges.find((item) => item.category === 'Food').changePercent, 60);
  assert.equal(response.topMerchants[0].sharePercent, 50);
  assert.equal(response.coverage.completeness, 'unknown');
  assert.equal(response.coverage.analysisEligible, true);
  assert.equal(response.frequency.changePercent, 100);
});

test('only labels recurring candidates after three consecutive months with stable average payments', () => {
  const request = resolveConsumptionRequest({ period: 'last_6_months' }, { now, timeZone: 'UTC' });
  const response = buildConsumptionAnalytics({}, [
    { normalizedMerchant: 'netflix', merchant: 'Netflix', previous2Month: '2026-09', previousMonth: '2026-10', month: '2026-11', previous2Average: 500, previousAverage: 510, monthlyAverage: 490, previous2Count: 1, previousCount: 1, transactionCount: 1, variationPercent: 4 },
  ], request);
  assert.equal(response.recurringCandidates.items.length, 1);
  assert.equal(response.recurringCandidates.items[0].merchant, 'Netflix');
  assert.equal(response.recurringCandidates.items[0].transactionCount, 3);
});

test('aggregation pipelines always scope reads to the authenticated owner and selected currency', async () => {
  const request = resolveConsumptionRequest({ period: 'last_3_months', currency: 'INR' }, { now, timeZone: 'UTC' });
  const ownerId = 'authenticated-owner-id';
  const pipelines = [];
  const ExpenseModel = { aggregate: async (pipeline) => { pipelines.push(pipeline); return pipeline.some((stage) => stage.$facet) ? [{}] : []; } };
  await getConsumptionAnalytics({ ExpenseModel, userId: ownerId, request });
  assert.equal(pipelines.length, 2);
  for (const pipeline of pipelines) {
    assert.equal(pipeline[0].$match.user, ownerId);
    assert.equal(pipeline[0].$match.currency, 'INR');
    assert.ok(pipeline[0].$match.date.$gte instanceof Date);
    assert.ok(pipeline[0].$match.date.$lt instanceof Date);
  }
});

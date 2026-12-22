import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { notificationCandidates } from '../src/services/spendingNotifications.js';
import { classifyBudget } from '../src/services/dashboardFacts.js';

const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../reports/evaluation/notifications_final');
mkdirSync(out, { recursive: true });
const csv = (name, rows, columns) => {
  const keys = columns || Object.keys(rows[0] || {});
  const quote = (v) => '"' + String(v ?? '').replaceAll('"', '""') + '"';
  writeFileSync(path.join(out, name), keys.join(',') + '\n' + rows.map((r) => keys.map((k) => quote(r[k])).join(',')).join('\n') + '\n');
};
// Independent policy expectations include cases where a useful alert can be
// missed by the current thresholds. These are illustrative judgments.
const cases = [
  ['quiet month', 2, 80, true, 5, 5, 0, 0, false, []],
  ['many tiny purchases', 20, 900, true, 5, 5, 0, 0, false, ['SMALL_SPEND']],
  ['large nine purchases', 9, 1800, true, 5, 5, 0, 0, false, ['SMALL_SPEND']],
  ['ten negligible purchases', 10, 100, true, 5, 5, 0, 0, false, []],
  ['exact small threshold', 10, 1000, true, 5, 5, 0, 0, false, ['SMALL_SPEND']],
  ['just under small amount', 10, 999, true, 5, 5, 0, 0, false, []],
  ['sustained category rise', 0, 0, true, 6, 6, 50, 500, false, ['CATEGORY_GROWTH']],
  ['normal variation', 0, 0, true, 6, 6, 12, 120, false, []],
  ['large rise few payments', 0, 0, true, 2, 2, 80, 800, false, ['CATEGORY_GROWTH']],
  ['small base rise', 0, 0, true, 4, 4, 50, 20, false, []],
  ['exact growth thresholds', 0, 0, true, 3, 3, 25, 100, false, ['CATEGORY_GROWTH']],
  ['missing prior history', 0, 0, false, 4, 0, 100, 1000, false, []],
  ['one possible subscription', 0, 0, true, 4, 4, 0, 0, true, ['RECURRING']],
  ['two alerts together', 12, 1200, true, 5, 5, 40, 400, true, ['SMALL_SPEND', 'CATEGORY_GROWTH', 'RECURRING']],
  ['declining category', 0, 0, true, 5, 5, -30, -300, false, []],
  ['new merchant no history', 0, 0, false, 5, 0, 0, 0, false, []],
];
const results = cases.map(([name, count, total, eligible, current, previous, pct, delta, recurring, expected], i) => {
  const report = { period: { currency: 'INR', start: '2026-01-01' },
    smallSpending: { threshold: 200, transactionCount: count, totalAmount: total },
    coverage: { analysisEligible: eligible },
    categoryChanges: [{ category: 'Food', transactionCount: current, comparisonTransactionCount: previous, changePercent: pct, changeAmount: delta }],
    recurringCandidates: { items: recurring ? [{ normalizedMerchant: 'example', merchant: 'Example', averageMonthlyAmount: 499 }] : [] } };
  const start = performance.now();
  const actual = notificationCandidates(report);
  const elapsedMs = performance.now() - start;
  const repeated = notificationCandidates(report);
  const types = actual.map((a) => a.type);
  return { id: i + 1, name, expected: expected.join('|'), actual: types.join('|'),
    tp: types.filter((t) => expected.includes(t)).length, fp: types.filter((t) => !expected.includes(t)).length,
    fn: expected.filter((t) => !types.includes(t)).length, elapsedMs: elapsedMs.toFixed(3),
    repeatStable: actual.map((a) => a.key).join() === repeated.map((a) => a.key).join() };
});
const budgets = [[79, 100, 'INR', 'INR', 'ok'], [80, 100, 'INR', 'INR', 'warning'],
  [100, 100, 'INR', 'INR', 'over'], [120, 100, 'INR', 'INR', 'over'], [100, 100, 'USD', 'INR', 'currency-mismatch'],
  [0, null, 'INR', 'INR', null]].map(([spent, budget, budgetCurrency, currency, expected]) => {
  const actual = classifyBudget(spent, budget, budgetCurrency, currency);
  return { spent, budget, budgetCurrency, currency, expected, actual, match: actual === expected };
});
csv('scenario_benchmark.csv', results.map(({ id, name, expected }) => ({ id, name, expected })));
csv('trigger_results.csv', results);
csv('deduplication_results.csv', results.map(({ id, repeatStable }) => ({ id, repeatStable })));
csv('cooldown_results.csv', [{ status: 'not_implemented', explanation: 'Period-based unique keys suppress repeats; no separate cooldown timer is implemented.' }]);
csv('persistence_results.csv', [{ status: 'see_integration_test', explanation: 'Pure replay does not exercise MongoDB. Run backend/test/spendingNotifications.integration.test.js with disposable MONGODB_TEST_URI for repeated persistence.' }]);
csv('budget_results.csv', budgets);
const sum = (key) => results.reduce((n, r) => n + r[key], 0);
writeFileSync(path.join(out, 'final_report.md'), `# Notification replay\n\nIndependent illustrative policy scenarios: ${results.length}. Trigger-level TP ${sum('tp')}, FP ${sum('fp')}, FN ${sum('fn')}. Precision ${sum('tp')}/${sum('tp') + sum('fp')}, recall ${sum('tp')}/${sum('tp') + sum('fn')}. Stable repeat keys ${results.filter((r) => r.repeatStable).length}/${results.length}. Budget classifications ${budgets.filter((r) => r.match).length}/${budgets.length}.\n\nThis is a synthetic pure-function replay. It does not measure user satisfaction, database persistence, concurrency or timed cooldowns.\n`);
writeFileSync(path.join(out, 'error_analysis.md'), '# Error analysis\n\nThe large aggregate of nine purchases, the twenty small purchases below the amount threshold, and the two-payment category spike are labelled useful by the illustrative policy. Conservative thresholds miss these three cases. The existing period key is not a timed cooldown. Real user-labelled outcomes are unavailable.\n');
console.log(JSON.stringify({ scenarios: results.length, tp: sum('tp'), fp: sum('fp'), fn: sum('fn'), budgets: budgets.filter((r) => r.match).length }));

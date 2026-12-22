import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { selectFinancialTool } from '../src/services/aiIntent.js';
import { notificationCandidates } from '../src/services/spendingNotifications.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../reports/evaluation');
function csv(folder, name, rows) {
  mkdirSync(path.join(root, folder), { recursive: true });
  const keys = Object.keys(rows[0]);
  const quote = (v) => '"' + String(v ?? '').replaceAll('"', '""') + '"';
  writeFileSync(path.join(root, folder, name), [keys.join(','), ...rows.map((r) => keys.map((k) => quote(r[k])).join(','))].join('\n') + '\n');
}
const cases = [
  ['What are my top merchants in the last 6 months?', 'get_consumption_insights'],
  ['How has my spending frequency changed?', 'get_consumption_insights'],
  ['Show my recurring payments over the last three months', 'get_consumption_insights'],
  ['What are my biggest expenses this month?', 'get_top_expenses'],
  ['Where am I overspending?', 'get_category_spending'],
  ['Can I afford my laptop goal in six months?', 'get_goal_progress'],
  ['Why did my spending increase this month?', 'get_monthly_summary'],
  ['How much did I spend last year?', null],
  ['How much did I spend this week?', null],
  ['What did I spend on Uber this month?', 'get_category_spending'],
];
// Paraphrases are authored synthetic cases. Expectations are fixed by the scenario.
const questions = cases.flatMap(([question, expected]) =>
  [question, 'Please tell me: ' + question, 'For my records, ' + question,
    'Can you explain this: ' + question, 'I want to know: ' + question,
    'Looking at my finances, ' + question].map((text) => {
    const selected = selectFinancialTool(text);
    return { question: text, expectedTool: expected || 'ABSTAIN', selectedTool: selected?.name || 'ABSTAIN',
      correct: (selected?.name || null) === expected, source: 'synthetic' };
  }));
csv('assistant', 'tool_selection_results.csv', questions);

const scenarios = [];
for (let i = 0; i < 40; i++) {
  const small = i % 4;
  const growth = i % 5;
  const recurring = i % 3 === 0;
  const report = {
    period: { currency: 'INR', start: '2026-12-01' },
    smallSpending: { threshold: 200, transactionCount: [0, 9, 10, 15][small], totalAmount: [0, 900, 1000, 1800][small] },
    coverage: { analysisEligible: growth !== 4 },
    categoryChanges: [{ category: 'Food', transactionCount: 5, comparisonTransactionCount: 4,
      changePercent: [0, 24, 25, 50, 50][growth], changeAmount: [0, 150, 100, 200, 200][growth] }],
    recurringCandidates: { items: recurring ? [{ normalizedMerchant: 'example', merchant: 'Example', averageMonthlyAmount: 499 }] : [] },
  };
  const expected = [
    ...([false, false, true, true][small] ? ['SMALL_SPEND'] : []),
    ...([false, false, true, true, false][growth] ? ['CATEGORY_GROWTH'] : []),
    ...(recurring ? ['RECURRING'] : []),
  ];
  const actual = notificationCandidates(report).map((item) => item.type);
  scenarios.push({ scenario: i + 1, expected: expected.join('|'), actual: actual.join('|'),
    correct: [...expected].sort().join() === [...actual].sort().join(), source: 'synthetic report inputs' });
}
csv('notifications', 'trigger_results.csv', scenarios);
csv('notifications', 'scenario_dataset.csv', scenarios.map((s) => ({ scenario: s.scenario, expected: s.expected, source: s.source })));
const metrics = ['SMALL_SPEND', 'CATEGORY_GROWTH', 'RECURRING'].map((type) => {
  const has = (s, key) => s[key].split('|').includes(type);
  const tp = scenarios.filter((s) => has(s, 'expected') && has(s, 'actual')).length;
  const fp = scenarios.filter((s) => !has(s, 'expected') && has(s, 'actual')).length;
  const fn = scenarios.filter((s) => has(s, 'expected') && !has(s, 'actual')).length;
  return { type, tp, fp, fn, precision: tp + fp ? tp / (tp + fp) : null, recall: tp + fn ? tp / (tp + fn) : null };
});
csv('notifications', 'precision_recall.csv', metrics);
console.log(JSON.stringify({ toolQuestions: questions.length, correctTools: questions.filter((q) => q.correct).length,
  notificationScenarios: scenarios.length, exactTriggers: scenarios.filter((s) => s.correct).length, metrics }, null, 2));

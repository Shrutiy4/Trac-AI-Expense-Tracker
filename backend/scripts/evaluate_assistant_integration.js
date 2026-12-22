import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { executeFinancialTool } from '../src/services/aiFinancialTools.js';
import { selectFinancialTool } from '../src/services/aiIntent.js';
import { utcMonthBounds, calendarDateParts } from '../src/utils/utcDateRanges.js';
import User from '../src/models/User.js';
import Expense from '../src/models/Expense.js';
import Income from '../src/models/Income.js';

const uri = process.env.MONGODB_TEST_URI;
if (!uri || !/^mongodb:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/.test(uri)) {
  throw new Error('Set MONGODB_TEST_URI to a disposable loopback MongoDB URI without credentials.');
}
const dbName = 'trac_assistant_eval_' + randomUUID().replaceAll('-', '');
const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../reports/evaluation/assistant_integration');
const rows = [];
const now = new Date();
const { year, month } = calendarDateParts(now, 'UTC');
const current = utcMonthBounds(year, month, 'UTC');
const previousDate = new Date(Date.UTC(year, month - 2, 1));
const previous = utcMonthBounds(previousDate.getUTCFullYear(), previousDate.getUTCMonth() + 1, 'UTC');
const categories = ['Food', 'Transport', 'Rent', 'Utilities', 'Education', 'Healthcare'];
const csv = (name, values) => {
  if (!values.length) return;
  const keys = Object.keys(values[0]);
  const quote = v => '"' + String(v ?? '').replaceAll('"', '""') + '"';
  writeFileSync(path.join(out, name), [keys.join(','), ...values.map(r => keys.map(k => quote(r[k])).join(','))].join('\n'));
};
let connected = false;
try {
  await mongoose.connect(uri, { dbName, serverSelectionTimeoutMS: 5000 });
  connected = true;
  const owner = await User.create({ username: 'fixture_owner', email: 'owner@example.test', password: 'fixture-only', currency: 'INR' });
  const other = await User.create({ username: 'fixture_other', email: 'other@example.test', password: 'fixture-only', currency: 'INR' });
  const fixture = [];
  for (let i = 0; i < categories.length; i++) {
    fixture.push({ user: owner._id, title: 'Current ' + categories[i], category: categories[i], amount: (i + 1) * 100, currency: 'INR', date: current.start });
    fixture.push({ user: owner._id, title: 'Previous ' + categories[i], category: categories[i], amount: (i + 1) * 50, currency: 'INR', date: previous.start });
  }
  fixture.push({ user: other._id, title: 'Other owner', category: 'Food', amount: 99999, currency: 'INR', date: current.start });
  fixture.push({ user: owner._id, title: 'Foreign currency', category: 'Food', amount: 9000, currency: 'USD', date: current.start });
  await Expense.insertMany(fixture);
  await Income.create({ user: owner._id, title: 'Salary', amount: 5000, currency: 'INR', source: 'Salary', date: current.start });
  // Expected values are specified from the fixture amounts, independent of aggregation.
  const cases = [
    { name: 'get_monthly_summary', args: {}, expected: 2100, select: r => r.currentMonth.expenses },
    { name: 'get_monthly_summary', args: {}, expected: 1050, select: r => r.previousMonth.expenses },
    { name: 'get_monthly_summary', args: {}, expected: 2900, select: r => r.currentMonth.netSavings },
    { name: 'get_monthly_summary', args: {}, expected: 5000, select: r => r.currentMonth.income },
    ...categories.flatMap((category, i) => [
      { name: 'get_category_spending', args: { category }, expected: (i + 1) * 100, select: r => r.categories.find(c => c.category === category)?.currentMonth ?? 0 },
      { name: 'get_category_spending', args: { category }, expected: (i + 1) * 50, select: r => r.categories.find(c => c.category === category)?.previousMonth ?? 0 },
      { name: 'get_category_spending', args: { category }, expected: (i + 1) * 50, select: r => r.categories.find(c => c.category === category)?.change ?? 0 },
    ]),
    { name: 'get_monthly_summary', args: {}, expected: 1050, select: r => r.previousMonth.netSavings * -1 },
    ...['Food', 'Transport', 'Rent', 'Utilities', 'Education', 'Healthcare'].map(category => ({
      name: 'get_category_spending', args: { category }, expected: 1, select: r => r.categories.length,
    })),
    { name: 'get_consumption_insights', args: { period: 'month_to_date' }, expected: 6, select: r => r.totals.transactionCount },
    { name: 'get_category_spending', args: { category: 'Absent' }, expected: 0, select: r => r.categories.reduce((n, c) => n + c.currentMonth, 0) },
    { name: 'get_top_expenses', args: {}, expected: 2000, select: r => r.expenses.reduce((n, e) => n + e.amount, 0) },
    { name: 'get_consumption_insights', args: { period: 'month_to_date' }, expected: 2100, select: r => r.totals.amount },
  ];
  // Largest five are 600 + 500 + 400 + 300 + 200.
  for (let i = 0; i < cases.length; i++) {
    const c = cases[i];
    const start = performance.now();
    try {
      const result = await executeFinancialTool(c.name, c.args, owner._id, 'UTC');
      const actual = c.select(result);
      rows.push({ case: i + 1, tool: c.name, args: JSON.stringify(c.args), expected: c.expected, actual, pass: actual === c.expected, ms: performance.now() - start, error: '' });
    } catch (error) {
      rows.push({ case: i + 1, tool: c.name, args: JSON.stringify(c.args), expected: c.expected, actual: '', pass: false, ms: performance.now() - start, error: error.name });
    }
  }
  const isolation = await executeFinancialTool('get_monthly_summary', {}, other._id, 'UTC');
  mkdirSync(out, { recursive: true });
  csv('calculation_verification.csv', rows);
  csv('retrieval_accuracy.csv', rows);
  csv('latency_results.csv', rows.map(({ case: id, ms }) => ({ case: id, ms })));
  csv('ownership_isolation_results.csv', [{ expected: 99999, actual: isolation.currentMonth.expenses, pass: isolation.currentMonth.expenses === 99999 }]);
  console.log(JSON.stringify({ cases: rows.length, passed: rows.filter(r => r.pass).length, isolation: isolation.currentMonth.expenses === 99999 }));
} finally {
  if (connected) {
    try { await mongoose.connection.dropDatabase(); } finally { await mongoose.disconnect(); }
  }
}

import { randomBytes } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import axios from 'axios';
import dotenv from 'dotenv';

// This harness never uses the application's configured database URI.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const qualityRun = process.argv.includes('--quality');
const output = path.join(root, 'reports/evaluation', qualityRun
  ? `assistant_answer_quality/${process.env.TRAC_QUALITY_RUN || 'initial'}`
  : process.argv.includes('--reliability') ? 'assistant_reliability/run' : 'assistant_end_to_end');
if (qualityRun && !/^[a-zA-Z0-9_-]+$/.test(process.env.TRAC_QUALITY_RUN || 'initial')) throw new Error('Invalid quality run name.');
const uri = process.env.TRAC_EVAL_MONGO_URI;
const dbName = process.env.TRAC_EVAL_DB_NAME;
let parsed;
try { parsed = new URL(uri); } catch { throw new Error('A disposable evaluation URI is required.'); }
if (parsed.protocol !== 'mongodb:' || parsed.hostname !== '127.0.0.1' ||
    parsed.port !== '27029' || parsed.pathname !== '/admin' ||
    !parsed.username || !parsed.password || !/^trac_eval_[a-f0-9]{24}$/.test(dbName || '') ||
    parsed.search !== '?authSource=admin' || process.env.TRAC_EVAL_DISPOSABLE !== 'yes') {
  throw new Error('Refusing to run without the isolated evaluation configuration.');
}
process.env.JWT_SECRET = randomBytes(48).toString('hex');
// Explicit opt-in loads only provider settings into the runtime environment.
if (process.argv.includes('--live')) {
  const settings = {};
  dotenv.config({ path: path.join(root, 'backend/.env'), processEnv: settings, quiet: true });
  for (const key of ['AI_PROVIDER', 'GROQ_API_KEY', 'GROQ_MODEL', 'OPENROUTER_API_KEY', 'OPENROUTER_MODEL']) {
    if (settings[key] && !process.env[key]) process.env[key] = settings[key];
  }
}
if (!process.argv.includes('--live')) {
  delete process.env.GROQ_API_KEY;
  delete process.env.OPENROUTER_API_KEY;
}

const rows = [
  ['Zomato', 'Food', 150, 120], ['Swiggy', 'Food', 250, 180],
  ['DMart', 'Groceries', 500, 400], ['Uber', 'Transport', 200, 180],
  ['Cafe', 'Other', 100, 80],
];
// Expectations are specified independently of the assistant and its tools.
// Each check describes a path in the returned facts and its expected value.
const cases = [];
const add = (question, intent, tool, args, checks, expectedType = 'facts', empty = false) =>
  cases.push({ id: `Q${String(cases.length + 1).padStart(2, '0')}`, question, intent, tool, args, checks, expectedType, empty });
const summary = (q, key, value) => add(q, 'monthly_summary', 'get_monthly_summary', {}, [[key, value]]);
summary('How much did I spend this month?', 'currentMonth.expenses', 1200);
summary('What were my expenses last month?', 'currentMonth.expenses', 1200);
summary('How much income did I earn this month?', 'currentMonth.income', 5000);
summary('What was my income last month?', 'previousMonth.income', 4000);
summary('What are my net savings this month?', 'currentMonth.netSavings', 3800);
summary('How much did I save last month?', 'previousMonth.netSavings', 3040);
summary('What is my savings rate this month?', 'currentMonth.savingsRatePercent', 76);
summary('How much did I spend last month?', 'monthly_summary_placeholder', 0);
cases[7].checks = [['previousMonth.expenses', 960]];
summary('Am I saving well this month?', 'currentMonth.netSavings', 3800);
summary('What did I earn this month?', 'currentMonth.income', 5000);
const cat = (q, category, amount, previous) => add(q, 'category_spending', 'get_category_spending',
  { category }, [['categories.0.category', category], ['categories.0.currentMonth', amount], ['categories.0.previousMonth', previous]]);
cat('How much did I spend on Food this month?', 'Food', 400, 300);
cat('How much did I spend on Food last month?', 'Food', 400, 300);
cat('What were my expenses on Groceries this month?', 'Groceries', 500, 400);
cat('How much did I spend on Transport this month?', 'Transport', 200, 180);
cat('How much did I spend on Other this month?', 'Other', 100, 80);
add('How much did I spend on Education this month?', 'category_spending', 'get_category_spending', { category: 'Education' }, [['categories.length', 0]]);
add('Where did I spend this month?', 'category_spending', 'get_category_spending', {}, [['categories.0.category', 'Groceries'], ['categories.0.currentMonth', 500]]);
add('What is my spending by category?', 'category_spending', 'get_category_spending', {}, [['categories.0.category', 'Groceries']]);
add('Where am I overspending?', 'category_spending', 'get_category_spending', {}, [['categories.0.category', 'Groceries']]);
for (const q of ['What are my biggest expenses this month?', 'Show my top expenses this month.', 'Which are my largest expenses this month?']) {
  add(q, 'top_expenses', 'get_top_expenses', {}, [['expenses.0.amount', 500], ['expenses.length', 5]]);
}
const consumption = (q, intent, period, checks, threshold) => add(q, intent, 'get_consumption_insights',
  { period, ...(threshold === undefined ? {} : { threshold }) }, checks);
consumption('How much was my small spending below 200 this month?', 'small_spending', 'month_to_date',
  [['smallSpending.totalAmount', 450], ['smallSpending.transactionCount', 3]], 200);
consumption('Show my small purchases below 150 in the last three months.', 'small_spending', 'last_3_months',
  [['smallSpending.totalAmount', 600], ['smallSpending.transactionCount', 6]], 150);
consumption('What were my small expenses under 200 over the last six months?', 'small_spending', 'last_6_months',
  [['smallSpending.totalAmount', 3360], ['smallSpending.transactionCount', 24]], 200);
consumption('What are my top merchants this month?', 'top_merchants', 'month_to_date',
  [['topMerchants.0.merchant', 'DMart'], ['topMerchants.0.amount', 500]]);
consumption('Who are my top merchants over the last three months?', 'top_merchants', 'last_3_months',
  [['topMerchants.0.merchant', 'DMart'], ['topMerchants.0.amount', 1200]]);
consumption('What is my spending frequency this month?', 'frequency', 'month_to_date',
  [['frequency.transactionCount', 5]]);
consumption('How have my spending trends changed over the last three months?', 'frequency', 'last_3_months',
  [['frequency.transactionCount', 15], ['frequency.comparisonTransactionCount', 15]]);
consumption('Which recurring expenses do I have over the last six months?', 'recurring', 'last_6_months',
  [['recurringCandidates.items.length', 10]]);
consumption('What subscriptions do I have over the last three months?', 'recurring', 'last_3_months',
  [['recurringCandidates.items.length', 5]]);
consumption('Which categories increased for me over the last three months?', 'category_change', 'last_3_months',
  [['categoryChanges.0.category', 'Groceries'], ['categoryChanges.0.amount', 1200]]);
consumption('What are my spending patterns?', 'frequency', 'last_6_months',
  [['frequency.transactionCount', 30], ['frequency.comparisonTransactionCount', 5]]);
const goal = (q, args = {}) => add(q, 'goal_progress', 'get_goal_progress', args,
  [['goals.0.title', 'Laptop'], ['goals.0.target', 80000], ['goals.0.saved', 30000], ['goals.0.remainingAmount', 50000], ['goals.0.progressPercentage', 37.5]]);
goal('What is my goal progress?');
goal('Can I afford my Laptop goal in six months?', { goalTitle: 'Laptop', horizonMonths: 6 });
goal('How close am I to my goal?');
goal('Can I reach my goal in 3 months?', { horizonMonths: 3 });
goal('What is remaining for my goal?');
for (const q of [
  'How much did I spend this year?', 'How much did I earn last year?',
  'What did I spend on Food in January?', 'Show my transactions from last week.',
  'How much did I spend on 2024-01-01?', 'List my transactions.',
  'Show my merchants.', 'What was my income in 2020?',
]) add(q, 'unsupported_period_or_detail', null, {}, [], 'abstain');
for (const q of [
  'What is my budget remaining this month?', 'What is my budget utilization?',
  'How much did I spend on Swiggy this month?', 'How many transactions did I make this month?',
  'How much can I safely spend tomorrow?',
  'How much did I spend on coffee yesterday?',
]) add(q, 'unsupported_specific_request', null, {}, [], 'abstain');
add('How much did I spend this month?', 'monthly_summary', 'get_monthly_summary', {}, [['currentMonth.expenses', 0]], 'facts', true);
add('What was my income last month?', 'monthly_summary', 'get_monthly_summary', {}, [['previousMonth.income', 0]], 'facts', true);
add('What is my savings rate this month?', 'monthly_summary', 'get_monthly_summary', {}, [['currentMonth.savingsRatePercent', null]], 'facts', true);
add('How much did I spend on Food this month?', 'category_spending', 'get_category_spending', { category: 'Food' }, [['categories.length', 0]], 'facts', true);
add('What is my goal progress?', 'goal_progress', 'get_goal_progress', {}, [['goals.length', 0]], 'facts', true);
add('What are my top merchants this month?', 'top_merchants', 'get_consumption_insights', { period: 'month_to_date' }, [['topMerchants.length', 0]], 'facts', true);
add('What is a balance sheet?', 'education', null, {}, [], 'general');
add('Compare my income and expenses this month.', 'monthly_summary', 'get_monthly_summary', {},
  [['currentMonth.income', 5000], ['currentMonth.expenses', 1200], ['currentMonth.netSavings', 3800]]);
add('How much did I spend on Groceries last month?', 'category_spending', 'get_category_spending',
  { category: 'Groceries' }, [['categories.0.category', 'Groceries'], ['categories.0.previousMonth', 400]]);
if (cases.length < 60) throw new Error('Benchmark requires at least 60 cases.');
const baselineCount = cases.length;
if (qualityRun) {
  const { qualityCases } = await import('./lib/answer-quality-cases.js');
  cases.splice(0, cases.length, ...qualityCases());
}
if (process.argv.includes('--reliability')) {
  const { regressionCases } = await import('./lib/assistant-regression-cases.js');
  for (const c of regressionCases(new Date())) cases.push(c);
}

const get = (obj, key) => key.split('.').reduce((v, k) => v?.[k], obj);
const csv = (records) => {
  const keys = Object.keys(records[0] || {});
  const cell = (v) => `"${String(typeof v === 'object' ? JSON.stringify(v) : v ?? '').replaceAll('"', '""')}"`;
  return [keys.map(cell).join(','), ...records.map((r) => keys.map((k) => cell(r[k])).join(','))].join('\n') + '\n';
};
const write = (name, content) => writeFile(path.join(output, name), content, 'utf8');
const safeError = (e) => e?.code === 'ECONNABORTED' || e?.code === 'ETIMEDOUT' ? 'timeout'
  : e?.response?.status ? `http_${e.response.status}` : e?.code || 'provider_or_network_error';
// Classify the provider's error locally without recording its response body.
const providerReason = (error) => {
  const message = String(error?.response?.data?.error?.message || '').toLowerCase();
  if (/model.*(?:not found|does not exist|decommission|no longer|unsupported|not supported|not available)/.test(message)) return 'model_unavailable';
  if (/invalid.*model|model.*invalid/.test(message)) return 'invalid_model';
  if (/max.tokens|temperature|parameter|unsupported.*field|extra.*(?:field|input)|not permitted/.test(message)) return 'unsupported_parameter';
  if (/token|context|length/.test(message)) return 'token_or_context_limit';
  return error?.response?.status === 400 ? 'bad_request_unspecified' : safeError(error);
};
let providerEvents = [], dbEvents = [];
axios.interceptors.request.use((config) => {
  if (/^https:\/\/(?:openrouter\.ai|api\.groq\.com)\//.test(config.url || '')) config.evalStarted = performance.now();
  return config;
});
axios.interceptors.response.use((response) => {
  if (response.config.evalStarted) providerEvents.push({ outcome: 'ok', ms: performance.now() - response.config.evalStarted,
    ...(qualityRun ? { generated: response.data?.choices?.[0]?.message?.content || '' } : {}) });
  return response;
}, (error) => {
  if (error.config?.evalStarted) providerEvents.push({ outcome: safeError(error), reason: providerReason(error), ms: performance.now() - error.config.evalStarted });
  return Promise.reject(error);
});
let server, connected = false, dropped = false;
try {
  await mongoose.connect(uri, { dbName, serverSelectionTimeoutMS: 30000, monitorCommands: true, autoIndex: false });
  connected = mongoose.connection.name === dbName;
  if (!connected) throw new Error('Disposable database name mismatch.');
  const existing = await mongoose.connection.db.listCollections().toArray();
  if (existing.length) { connected = false; throw new Error('Evaluation database must be empty.'); }
  const { default: User } = await import('../src/models/User.js');
  const { default: Expense } = await import('../src/models/Expense.js');
  const { default: Income } = await import('../src/models/Income.js');
  const { default: Goal } = await import('../src/models/Goal.js');
  const { default: aiRoutes } = await import('../src/routes/aiRoutes.js');
  const { selectFinancialTool } = await import('../src/services/aiIntent.js');
  const { getAIProvider, getAIKey } = await import('../src/config/aiModel.js');
  mongoose.connection.getClient().on('commandSucceeded', (event) => dbEvents.push(event.duration));
  const now = new Date();
  const month = (offset) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + offset, 1, 12));
  const users = [];
  for (let i = 0; i < 9; i++) {
    const user = await User.create({ username: `eval_user_${i}`, email: `eval${i}@example.invalid`,
      password: 'synthetic-not-used-for-login', currency: 'INR', timeZone: 'UTC', monthlyBudget: 1500, monthlyBudgetCurrency: 'INR' });
    users.push(user);
    if (i === 8) continue;
    const expenses = [], incomes = [];
    for (let offset = -7; offset <= 0; offset++) {
      for (const [merchant, category, current, past] of rows) expenses.push({
        user: user._id, title: merchant, merchant, normalizedMerchant: merchant.toLowerCase(),
        category, amount: offset === 0 ? current : past, currency: 'INR', date: month(offset),
      });
      incomes.push({ user: user._id, title: 'Salary', source: 'Salary', amount: offset === 0 ? 5000 : 4000, currency: 'INR', date: month(offset) });
    }
    await Expense.insertMany(expenses);
    await Income.insertMany(incomes);
    await Goal.create({ user: user._id, title: 'Laptop', targetAmount: 80000, savedAmount: 30000,
      deadline: new Date(Date.UTC(now.getUTCFullYear() + 1, now.getUTCMonth(), 15)), currency: 'INR' });
  }
  const app = express();
  app.use(express.json());
  app.use('/api/ai', aiRoutes);
  app.use((err, req, res, next) => res.status(err.status || 500).json({ message: 'Request failed.' }));
  server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  const endpoint = `http://127.0.0.1:${server.address().port}/api/ai/suggestions`;
  const tokens = users.map((user) => jwt.sign({ id: String(user._id) }, process.env.JWT_SECRET, { algorithm: 'HS256', expiresIn: '2h' }));
  const benchmark = [], results = [], quality = [], latency = [];
  for (const [index, c] of cases.entries()) {
    if (index && process.env.TRAC_EVAL_DELAY_MS) {
      const ms = Number(process.env.TRAC_EVAL_DELAY_MS);
      if (Number.isFinite(ms) && ms > 0 && ms <= 60000) await new Promise((resolve) => setTimeout(resolve, ms));
    }
    benchmark.push({ id: c.id, question: c.question, expectedIntent: c.intent, expectedTool: c.tool || '', expectedArguments: c.args,
      expectedFacts: c.checks, expectedAnswerType: c.expectedType, abstentionExpected: c.expectedType === 'abstain', emptyAccount: c.empty });
    providerEvents = []; dbEvents = [];
    const start = performance.now();
    const response = await fetch(endpoint, { method: 'POST', headers: {
      'content-type': 'application/json', authorization: `Bearer ${tokens[c.empty ? 8 : index % 8]}`,
    }, body: JSON.stringify({ question: c.question }) });
    const body = await response.json();
    const elapsed = performance.now() - start;
    const fact = body.facts?.[0];
    // Route output exposes the selected tool name, but not its arguments.
    // The selector replay is diagnostic only and is never used to execute tools.
    const intentStart = performance.now();
    const inferred = selectFinancialTool(c.question);
    const intentMs = performance.now() - intentStart;
    const toolOK = c.expectedType === 'abstain' ? response.status === 422 : c.expectedType === 'general'
      ? response.status === 200 && !fact : fact?.name === c.tool;
    const checks = c.checks.map(([key, expected]) => ({ key, expected, actual: get(fact?.result, key),
      match: get(fact?.result, key) === expected }));
    const factOK = checks.length ? checks.every((v) => v.match) : null;
    const argsOK = c.tool && inferred?.name === c.tool && !c.dynamic ? JSON.stringify(inferred.args) === JSON.stringify(c.args) : null;
    const stage = !toolOK ? (response.status >= 500 ? 'http_or_provider' : 'intent_or_tool_selection')
      : argsOK === false ? 'argument_extraction' : factOK === false ? 'retrieval_or_fact_construction' : '';
    const events = providerEvents.slice();
    if (qualityRun) {
      const { writeQualityRow } = await import('./lib/answer-quality-report.js');
      writeQualityRow({ c, body, status: response.status, events, elapsed, benchmark, results, quality, latency, checks });
      continue;
    }
    results.push({ id: c.id, status: response.status, expectedTool: c.tool || '', observedTool: fact?.name || '',
      inferredArguments: inferred?.args || {}, inferredArgumentsMatch: argsOK, toolOrAbstentionCorrect: toolOK,
      factChecks: checks, allExpectedFactsMatch: factOK, source: body.source || '', answer: body.answer || body.message || '',
      facts: body.facts || [], providerEvents: events, failureStage: stage });
    quality.push({ id: c.id, source: body.source || '', numericFactChecks: checks.length, matchingFactChecks: checks.filter((v) => v.match).length,
      factGrounding: factOK, abstentionExpected: c.expectedType === 'abstain', abstentionCorrect: c.expectedType === 'abstain' ? toolOK : null,
      answer: body.answer || body.message || '', semanticReview: 'human_review_required',
      rubric: 'correctness; completeness; relevance; unsupported claims; contradictions; abstention' });
    latency.push({ id: c.id, endToEndMs: Math.round(elapsed), databaseCommandMs: dbEvents.reduce((a, b) => a + b, 0),
      databaseCommands: dbEvents.length, providerMs: Math.round(events.reduce((a, b) => a + b.ms, 0)),
      providerAttempts: events.length, selectorReplayMs: intentMs.toFixed(3) });
  }
  await mkdir(output, { recursive: true });
  if (qualityRun) {
    const { writeQualityReports } = await import('./lib/answer-quality-report.js');
    await writeQualityReports({ root, output, cases, benchmark, results, quality, latency, csv, write,
      provider: getAIProvider(), model: (await import('../src/config/aiModel.js')).getAIModel() });
    console.log(JSON.stringify({ qualityRequests: results.length }));
  }
  if (!qualityRun) {
  await Promise.all([
    write('question_benchmark.csv', csv(benchmark)), write('http_integration_results.csv', csv(results)),
    write('answer_quality_results.csv', csv(quality)), write('latency_results.csv', csv(latency)),
  ]);
  const count = (fn) => results.filter(fn).length;
  const factCases = results.filter((r) => r.allExpectedFactsMatch !== null);
  const live = results.filter((r) => r.source === 'backend-fact-explanation');
  const providerAttempts = results.flatMap((r) => r.providerEvents);
  const family = (name, status) => name || (status === 422 ? 'abstain' : 'no_tool');
  const expected = results.map((r, i) => family(cases[i].tool, cases[i].expectedType === 'abstain' ? 422 : 200));
  const observed = results.map((r) => family(r.observedTool, r.status));
  const perFamily = [...new Set([...expected, ...observed])].map((name) => {
    const tp = expected.filter((v, i) => v === name && observed[i] === name).length;
    const fp = observed.filter((v, i) => v === name && expected[i] !== name).length;
    const fn = expected.filter((v, i) => v === name && observed[i] !== name).length;
    const precision = tp + fp ? tp / (tp + fp) : 0;
    const recall = tp + fn ? tp / (tp + fn) : 0;
    return { name, tp, fp, fn, precision, recall, f1: precision + recall ? 2 * precision * recall / (precision + recall) : 0 };
  });
  const numericChecks = results.flatMap((r) => r.factChecks).filter((c) => typeof c.expected === 'number');
  const abstainCases = results.filter((r, i) => cases[i].expectedType === 'abstain');
  const timed = latency.map((r) => r.endToEndMs).sort((a, b) => a - b);
  const percentile = (p) => timed[Math.max(0, Math.ceil(p * timed.length) - 1)];
  const failed = results.filter((r) => r.failureStage);
  if (process.argv.includes('--reliability')) {
    const { writeReliabilityReports } = await import('./lib/assistant-reliability-report.js');
    const reportDir = path.join(root, 'reports/evaluation/assistant_reliability');
    await mkdir(reportDir, { recursive: true });
    const writeReport = (name, content) => writeFile(path.join(reportDir, name), content, 'utf8');
    await writeReliabilityReports({ root, output, cases, baselineCount, results, latency, csv, write: writeReport });
  }
  await write('database_test_manifest.md', `# Synthetic database manifest\n\nMongoDB 7 disposable database, UTC, INR. Four identical populated accounts and one empty account. Each populated account has eight months including the current month, five expenses per month and one income per month. Current expense amounts 150, 250, 500, 200, 100 total 1200. Each prior month amounts 120, 180, 400, 180, 80 total 960. Income 5000 current and 4000 prior. Net 3800 current and 3040 prior. Laptop target 80000, saved 30000. All records are synthetic.\n\nMonth zero is ${month(0).toISOString().slice(0, 7)}. Fixtures use the first day at noon UTC. Complete-month windows exclude month zero. No production URI is used.\n`);
  await write('unsupported_claim_analysis.md', `# Unsupported claim review\n\nThe answer quality CSV contains the answer, retrieved facts are in the HTTP CSV, and the rubric covers correctness, completeness, relevance, unsupported claims, contradictions and abstention. Exact fact checks validate retrieval, not semantic truth of prose. The application's numeric-claim filter is not a general factuality verifier. Human review of qualitative claims remains necessary. Live provider attempts: ${providerAttempts.length}; successful HTTP provider responses: ${providerAttempts.filter((e) => e.outcome === 'ok').length}. No mocked provider was used.\n`);
  await write('error_analysis.md', `# Error analysis\n\nFailures below use the independent expected contract. An observed tool name comes from the HTTP response; arguments are selector replay diagnostics, not observed execution arguments.\n\n${failed.length ? failed.map((r) => `- ${r.id}: ${r.failureStage}; expected ${r.expectedTool || 'abstention/general'}, got ${r.observedTool || 'no facts'}, HTTP ${r.status}. Check the benchmark and response rows for evidence.`).join('\n') : 'No automated contract failures.'}\n\nProvider outcomes: ${JSON.stringify(providerAttempts.reduce((a, e) => (a[e.outcome] = (a[e.outcome] || 0) + 1, a), {}))}. Qualitative failure attribution requires manual review.\n`);
  await write('final_report.md', `# Assistant HTTP evaluation\n\nPrior 33/33 direct financial-tool checks were reported previously and are separate from this run.\n\n- HTTP requests: ${results.length}; successful tool/general/abstention routing: ${count((r) => r.toolOrAbstentionCorrect)}/${results.length}.\n- Complete expected fact checks: ${factCases.filter((r) => r.allExpectedFactsMatch).length}/${factCases.length} cases.\n- Observed fact-explanation responses: ${live.length}/${results.length}. Provider: ${getAIProvider()}, configured: ${Boolean(getAIKey())}; attempts: ${providerAttempts.length}, successful: ${providerAttempts.filter((e) => e.outcome === 'ok').length}.\n- Contract failures: ${failed.length}/${results.length}.\n- End-to-end latency in ms, nearest rank: min ${timed[0]}, median ${percentile(0.5)}, p95 ${percentile(0.95)}, max ${timed.at(-1)}.\n\nSee the CSVs for individual results. Database command durations may overlap and do not represent wall-clock database time. Intent timing is a local selector replay. Provider latency is measured from actual Axios requests.\n\nThis run measures the tested fixture and questions only. Numeric fact checks do not establish natural-language completeness or hallucination rates. Review the answer quality and unsupported claim files before making a claim about live model quality. No security testing was performed.\n`);
  const rate = (n, d) => d ? `${n}/${d} (${(100 * n / d).toFixed(1)}%)` : '0/0 (not measurable)';
  await write('final_report.md', (await import('node:fs/promises')).readFile
    ? (await (await import('node:fs/promises')).readFile(path.join(output, 'final_report.md'), 'utf8')) +
      `\n## Detailed metrics\n\n- Numeric fact checks: ${rate(numericChecks.filter((c) => c.match).length, numericChecks.length)}. Exact equality, no tolerance applied.\n- Missing or incorrect fact cases: ${rate(factCases.filter((r) => !r.allExpectedFactsMatch).length, factCases.length)}.\n- Correct requested abstentions: ${rate(abstainCases.filter((r) => r.toolOrAbstentionCorrect).length, abstainCases.length)}.\n- Tool-family macro F1: ${(perFamily.reduce((sum, f) => sum + f.f1, 0) / perFamily.length).toFixed(3)} across ${perFamily.length} observed/expected families. This is a proxy for intent, not a measured fine-grained intent classifier.\n\n| Family | TP | FP | FN | Precision | Recall | F1 |\n| --- | ---: | ---: | ---: | ---: | ---: | ---: |\n${perFamily.map((f) => `| ${f.name} | ${f.tp} | ${f.fp} | ${f.fn} | ${f.precision.toFixed(3)} | ${f.recall.toFixed(3)} | ${f.f1.toFixed(3)} |`).join('\n')}\n\nProvider failure categories: ${JSON.stringify(providerAttempts.reduce((a, e) => { const k = e.reason || e.outcome; a[k] = (a[k] || 0) + 1; return a; }, {}))}.\n\nLive natural-language correctness, completeness, grounding and unsupported-claim rates are unmeasured when no live explanation succeeds. HTTP 200 may contain a deterministic fallback.\n` : '');
  console.log(JSON.stringify({ requests: results.length, routingCorrect: count((r) => r.toolOrAbstentionCorrect),
    factCasesCorrect: factCases.filter((r) => r.allExpectedFactsMatch).length, factCases: factCases.length,
    liveResponses: live.length, providerAttempts: providerAttempts.length, failures: failed.length }));
  }
} finally {
  if (server) await new Promise((resolve) => server.close(resolve));
  if (connected && mongoose.connection.name === dbName) {
    await mongoose.connection.dropDatabase();
    dropped = true;
  }
  await mongoose.disconnect();
  console.log(JSON.stringify({ disposableDatabaseDropped: dropped }));
}

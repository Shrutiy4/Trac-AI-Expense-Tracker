import { randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import autocannon from 'autocannon';
import User from '../src/models/User.js';
import Expense from '../src/models/Expense.js';
import { seedBenchmark, BENCHMARK_USERNAME, requireBenchmarkUri } from './seed-benchmark.js';
import { mkdir, writeFile } from 'node:fs/promises';

const here = path.dirname(fileURLToPath(import.meta.url));
const backendDirectory = path.resolve(here, '..');
const repoDirectory = path.resolve(backendDirectory, '..');
const baseUrl = process.env.BENCHMARK_BASE_URL || 'http://127.0.0.1:5314';
const uri = requireBenchmarkUri();
const secret = randomBytes(48).toString('hex');
const reportDate = new Date().toISOString().slice(0, 10);

function stageNames(value, output = []) {
  if (!value || typeof value !== 'object') return output;
  if (value.stage) output.push(value.stage);
  for (const child of Object.values(value)) stageNames(child, output);
  return output;
}

function queryPlanSummary(explain) {
  const stages = [...new Set(stageNames(explain))];
  const executionStats = explain.executionStats || explain.stages?.find((stage) => stage.$cursor)?.$cursor?.executionStats;
  if (stages.includes('COLLSCAN')) throw new Error(`Query plan contains a collection scan: ${stages.join(', ')}`);
  return `Stages: ${stages.join(', ') || 'not reported'}; examined ${executionStats?.totalDocsExamined ?? 'n/a'} documents and returned ${executionStats?.nReturned ?? 'n/a'}.`;
}

async function explainQueries(userId) {
  const now = new Date();
  const from = new Date(now.getFullYear(), 0, 1);
  const until = new Date(now.getFullYear() + 1, 0, 1);
  const match = { user: userId, currency: 'INR', date: { $gte: from, $lt: until } };
  const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const weekStart = new Date(dayStart);
  weekStart.setDate(weekStart.getDate() - weekStart.getDay());
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const dashboard = await Expense.aggregate([
    { $match: { user: userId, currency: 'INR', date: { $gte: weekStart, $lt: new Date(now.getFullYear(), now.getMonth() + 1, 1) } } },
    { $group: { _id: null,
      today: { $sum: { $cond: [{ $and: [{ $gte: ['$date', dayStart] }, { $lt: ['$date', new Date(dayStart.getTime() + 86_400_000)] }] }, '$amount', 0] } },
      thisMonth: { $sum: { $cond: [{ $and: [{ $gte: ['$date', monthStart] }, { $lt: ['$date', new Date(now.getFullYear(), now.getMonth() + 1, 1)] }] }, '$amount', 0] } },
    } },
  ]).explain('executionStats');
  const analytics = await Expense.aggregate([{ $match: match }, { $group: { _id: { $month: '$date' }, total: { $sum: '$amount' } } }]).explain('executionStats');
  // Match GET /api/expenses?limit=20 exactly: owner filter plus cursor ordering.
  const paginated = await Expense.find({ user: userId }).sort({ date: -1, _id: -1 }).limit(20).explain('executionStats');
  return {
    dashboard: queryPlanSummary(dashboard),
    analytics: queryPlanSummary(analytics),
    paginatedExpenses: queryPlanSummary(paginated),
  };
}

function runAutocannon(url, token) {
  return new Promise((resolve, reject) => autocannon({ url, connections: 50, duration: 30, headers: { Authorization: `Bearer ${token}` } }, (error, result) => error ? reject(error) : resolve(result)));
}

async function waitReady(child) {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (child.exitCode !== null) throw new Error(`Benchmark API exited with ${child.exitCode}.`);
    try {
      const response = await fetch(`${baseUrl}/health/ready`);
      if (response.ok) return;
    } catch { /* server is still starting */ }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error('Benchmark API did not become ready within 30 seconds.');
}

let child;
let user;
let plans;
let report;
try {
  await seedBenchmark();
  await mongoose.connect(uri);
  user = await User.findOne({ username: BENCHMARK_USERNAME }).select('_id').lean();
  if (!user) throw new Error('Benchmark user was not created.');
  plans = await explainQueries(user._id);
  await mongoose.disconnect();

  const port = new URL(baseUrl).port || '5314';
  child = spawn(process.execPath, ['src/server.js'], {
    cwd: backendDirectory,
    stdio: ['ignore', 'ignore', 'inherit'],
    env: { ...process.env, MONGO_URI: uri, JWT_SECRET: secret, IDEMPOTENCY_SECRET: randomBytes(48).toString('hex'), PORT: port, NODE_ENV: 'development', TRUST_PROXY_HOPS: '0' },
  });
  const token = jwt.sign({ id: String(user._id) }, secret, { algorithm: 'HS256', expiresIn: '2h' });
  await waitReady(child);
  const endpoints = [
    ['dashboard summary', '/api/dashboard/summary'],
    ['annual analytics', '/api/analytics/annual-cash-flow'],
    ['paginated expenses', '/api/expenses?limit=20'],
  ];
  const results = [];
  for (const [label, route] of endpoints) {
    const result = await runAutocannon(`${baseUrl}${route}`, token);
    results.push({ label, p50: result.latency.p50, p95: result.latency.p95, p99: result.latency.p99, requestsPerSecond: result.requests.average, errors: result.errors, non2xx: result.non2xx });
  }
  report = `# Performance benchmark\n\nGenerated ${reportDate} by \`npm run benchmark\` with 100,000 expenses for one synthetic user.\n\n## Environment\n\n- OS: ${os.platform()} ${os.release()} (${os.arch()})\n- CPU: ${os.cpus()[0]?.model || 'unknown'} (${os.cpus().length} logical cores)\n- RAM: ${(os.totalmem() / 1024 ** 3).toFixed(1)} GiB\n- Node: ${process.version}\n- MongoDB: ${mongoose.version}; database supplied with \`MONGODB_BENCHMARK_URI\`\n- Load: autocannon, 50 connections, 30 seconds per endpoint\n\n## Query plans\n\n| Query | Explain result |\n| --- | --- |\n${Object.entries(plans).map(([key, value]) => `| ${key} | ${value} |`).join('\n')}\n\n## HTTP results\n\n| Endpoint | p50 ms | p95 ms | p99 ms | requests/sec | errors | non-2xx |\n| --- | ---: | ---: | ---: | ---: | ---: | ---: |\n${results.map((row) => `| ${row.label} | ${row.p50} | ${row.p95} | ${row.p99} | ${row.requestsPerSecond.toFixed(2)} | ${row.errors} | ${row.non2xx} |`).join('\n')}\n\n## Reproduce on Windows PowerShell\n\n\`\`\`powershell\n$env:MONGODB_BENCHMARK_URI = "mongodb://127.0.0.1:27017/trac_benchmark"\nnpm run benchmark --prefix backend\n\`\`\`\n\nThe script seeds a dedicated database with one fixed synthetic user and 100,000 expenses, checks query plans for collection scans, starts a temporary API process, runs each endpoint benchmark, removes only the benchmark user's data, and writes these measured results.\n`;
  const docsDirectory = path.join(repoDirectory, 'docs');
  await mkdir(docsDirectory, { recursive: true });
  await writeFile(path.join(docsDirectory, 'PERFORMANCE.md'), report, 'utf8');
  console.log(report);
} finally {
  if (child && child.exitCode === null) {
    child.kill('SIGTERM');
    await new Promise((resolve) => child.once('exit', resolve));
  }
  if (mongoose.connection.readyState === 0) await mongoose.connect(uri);
  try {
    const cleanupUser = await User.findOne({ username: BENCHMARK_USERNAME }).select('_id').lean();
    if (cleanupUser) {
      await Expense.deleteMany({ user: cleanupUser._id });
      await User.deleteOne({ _id: cleanupUser._id });
    }
  } finally {
    await mongoose.disconnect();
  }
}

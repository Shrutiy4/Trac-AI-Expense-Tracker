import { randomBytes } from 'node:crypto';
import mongoose from 'mongoose';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import User from '../src/models/User.js';
import Expense from '../src/models/Expense.js';

export const BENCHMARK_USERNAME = 'trac_benchmark_user';
export const BENCHMARK_ROWS = 100_000;

export function requireBenchmarkUri(uri = process.env.MONGODB_BENCHMARK_URI) {
  if (!uri) throw new Error('Set MONGODB_BENCHMARK_URI to a dedicated test database.');
  const parsed = new URL(uri);
  const database = decodeURIComponent(parsed.pathname.replace(/^\//, '').split('/')[0] || parsed.searchParams.get('dbName') || '');
  if (!database.toLowerCase().includes('benchmark')) throw new Error('Benchmark URI must name a dedicated database containing "benchmark".');
  return uri;
}

export async function seedBenchmark() {
  const uri = requireBenchmarkUri();
  await mongoose.connect(uri);
  try {
    const user = await User.findOneAndUpdate({ username: BENCHMARK_USERNAME }, {
      $setOnInsert: { email: 'benchmark-user@invalid.local', password: randomBytes(32).toString('hex'), currency: 'INR' },
    }, { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true });
    await Expense.deleteMany({ user: user._id });
    await Expense.syncIndexes();
    const end = Date.now();
    const start = end - 3 * 365 * 24 * 60 * 60 * 1000;
    const categories = ['Food', 'Transport', 'Utilities', 'Shopping', 'Healthcare'];
    for (let offset = 0; offset < BENCHMARK_ROWS; offset += 1000) {
      const count = Math.min(1000, BENCHMARK_ROWS - offset);
      const rows = Array.from({ length: count }, (_, index) => {
        const ordinal = offset + index;
        const date = new Date(start + ((ordinal * 104729) % (end - start)));
        const merchant = `Benchmark merchant ${ordinal % 200}`;
        return {
          user: user._id, title: `Benchmark expense ${ordinal}`, merchant,
          normalizedMerchant: merchant.toLowerCase(), amount: ((ordinal % 100_000) + 100) / 100,
          currency: 'INR', category: categories[ordinal % categories.length], date,
          ingestionSource: 'MANUAL', needsReview: false,
        };
      });
      await Expense.insertMany(rows, { ordered: true });
    }
    console.log(JSON.stringify({ event: 'benchmark_seed_complete', userId: String(user._id), expenses: BENCHMARK_ROWS }));
    return { userId: user._id, username: BENCHMARK_USERNAME };
  } finally { await mongoose.disconnect(); }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await seedBenchmark();

import 'dotenv/config';
import mongoose from 'mongoose';

if (!process.env.MONGO_URI) throw new Error('MONGO_URI is required.');

const indexes = [
  ['expenses', { user: 1, needsReview: 1, date: -1, _id: -1 }],
  ['incomes', { user: 1, needsReview: 1, date: -1, _id: -1 }],
  ['csvimports', { user: 1, status: 1, updatedAt: -1, _id: -1 }],
  ['receipts', { user: 1, status: 1, confirmedExpense: 1 }],
];

try {
  await mongoose.connect(process.env.MONGO_URI);
  const results = await Promise.all(indexes.map(([collection, keys]) =>
    mongoose.connection.collection(collection).createIndex(keys, { name: Object.keys(keys).map((key) => `${key}_${keys[key]}`).join('_') }),
  ));
  console.log(`Attention feed indexes are ready: ${results.join(', ')}.`);
} finally {
  await mongoose.disconnect();
}

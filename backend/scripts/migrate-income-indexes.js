import 'dotenv/config';
import mongoose from 'mongoose';

if (!process.env.MONGO_URI) throw new Error('MONGO_URI is required.');

try {
  await mongoose.connect(process.env.MONGO_URI);
  const income = mongoose.connection.collection('incomes');
  const indexes = await income.indexes();
  await income.createIndex({ user: 1, currency: 1, date: -1, _id: -1 }, { name: 'user_1_currency_1_date_-1__id_-1' });
  await income.createIndex({ user: 1, source: 1, date: -1, _id: -1 }, { name: 'user_1_source_1_date_-1__id_-1' });
  await income.createIndex({ user: 1, category: 1, date: -1, _id: -1 }, { name: 'user_1_category_1_date_-1__id_-1' });
  const obsoleteSourceIndex = indexes.find((index) => index.name === 'user_1_source_1_date_-1');
  if (obsoleteSourceIndex) await income.dropIndex(obsoleteSourceIndex.name);
  console.log('Income query indexes are ready.');
} finally {
  await mongoose.disconnect();
}

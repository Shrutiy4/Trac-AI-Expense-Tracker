import 'dotenv/config';
import mongoose from 'mongoose';

if (!process.env.MONGO_URI) throw new Error('MONGO_URI is required.');

try {
  await mongoose.connect(process.env.MONGO_URI);
  const [expenses, incomes] = await Promise.all([
    mongoose.connection.collection('expenses').createIndex(
      { user: 1, ingestionSource: 1, date: -1, _id: -1 },
      { name: 'user_1_ingestionSource_1_date_-1__id_-1' },
    ),
    mongoose.connection.collection('incomes').createIndex(
      { user: 1, ingestionSource: 1, date: -1, _id: -1 },
      { name: 'user_1_ingestionSource_1_date_-1__id_-1' },
    ),
  ]);
  console.log(`Ingestion-source cursor indexes are ready: ${expenses}, ${incomes}.`);
} finally {
  await mongoose.disconnect();
}

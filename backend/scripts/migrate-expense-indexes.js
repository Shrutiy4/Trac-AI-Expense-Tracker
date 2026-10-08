import 'dotenv/config';
import mongoose from 'mongoose';

if (!process.env.MONGO_URI) throw new Error('MONGO_URI is required.');

try {
  await mongoose.connect(process.env.MONGO_URI);
  const expenses = mongoose.connection.collection('expenses');
  const indexes = await expenses.indexes();

  // Build replacements before removing the old category index so reads remain covered.
  await expenses.createIndex(
    { user: 1, date: -1, _id: -1 },
    { name: 'user_1_date_-1__id_-1' },
  );
  await expenses.createIndex(
    { user: 1, category: 1, date: -1, _id: -1 },
    { name: 'user_1_category_1_date_-1__id_-1' },
  );

  const obsoleteCategoryIndex = indexes.find((index) => index.name === 'user_1_category_1_date_-1');
  if (obsoleteCategoryIndex) await expenses.dropIndex(obsoleteCategoryIndex.name);
  console.log('Expense cursor indexes are ready.');
} finally {
  await mongoose.disconnect();
}

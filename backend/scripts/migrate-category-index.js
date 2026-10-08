import 'dotenv/config';
import mongoose from 'mongoose';
import { backfillNameKey } from './lib/backfill-name-key.js';

if (!process.env.MONGO_URI) throw new Error('MONGO_URI is required.');

try {
  await mongoose.connect(process.env.MONGO_URI);
  const collection = mongoose.connection.collection('categories');
  const indexes = await collection.indexes();
  const backfilled = await backfillNameKey(collection);
  const duplicates = await collection.aggregate([
    { $group: { _id: { createdBy: '$createdBy', nameKey: '$nameKey' }, count: { $sum: 1 } } },
    { $match: { count: { $gt: 1 } } },
    { $limit: 10 },
  ]).toArray();
  if (duplicates.length) throw new Error(`Resolve duplicate category names per owner before creating the unique index: ${duplicates.map((row) => row._id.nameKey).join(', ')}`);
  if (indexes.some((index) => index.name === 'name_1')) await collection.dropIndex('name_1');
  await collection.createIndex({ createdBy: 1, nameKey: 1 }, { unique: true, name: 'createdBy_1_nameKey_1' });
  console.log(`Category index migration complete. Normalized ${backfilled} names.`);
} finally {
  await mongoose.disconnect();
}

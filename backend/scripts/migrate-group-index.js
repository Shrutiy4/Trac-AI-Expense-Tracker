import 'dotenv/config';
import mongoose from 'mongoose';
import { backfillNameKey } from './lib/backfill-name-key.js';

if (!process.env.MONGO_URI) throw new Error('MONGO_URI is required.');
try {
  await mongoose.connect(process.env.MONGO_URI);
  const groups = mongoose.connection.collection('groups');
  const indexes = await groups.indexes();
  const backfilled = await backfillNameKey(groups);
  const duplicates = await groups.aggregate([
    { $group: { _id: { createdBy: '$createdBy', nameKey: '$nameKey' }, count: { $sum: 1 } } },
    { $match: { count: { $gt: 1 } } }, { $limit: 10 },
  ]).toArray();
  if (duplicates.length) throw new Error(`Resolve duplicate group names per owner first: ${duplicates.map((row) => row._id.nameKey).join(', ')}`);
  if (indexes.some((index) => index.name === 'name_1')) await groups.dropIndex('name_1');
  await groups.createIndex({ createdBy: 1, nameKey: 1 }, { unique: true, name: 'createdBy_1_nameKey_1' });
  console.log(`Group index migration complete. Normalized ${backfilled} names.`);
} finally { await mongoose.disconnect(); }

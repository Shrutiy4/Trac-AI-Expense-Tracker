import 'dotenv/config';
import mongoose from 'mongoose';
import { createSchemaIndexes } from './lib/create-schema-indexes.js';
import { schemaIndexModels } from './lib/schema-index-models.js';

if (!process.env.MONGO_URI) throw new Error('MONGO_URI is required.');

try {
  await mongoose.connect(process.env.MONGO_URI, { autoIndex: false });
  const completed = await createSchemaIndexes(schemaIndexModels);
  console.log(`Schema indexes are ready for ${completed.length} models: ${completed.join(', ')}.`);
} finally {
  await mongoose.disconnect();
}

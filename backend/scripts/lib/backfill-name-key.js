import { normalizedNameKey } from '../../src/utils/nameNormalization.js';

const BATCH_SIZE = 500;

export async function backfillNameKey(collection) {
  let operations = [];
  let updated = 0;
  async function flush() {
    if (!operations.length) return;
    const result = await collection.bulkWrite(operations, { ordered: false });
    updated += result.modifiedCount;
    operations = [];
  }

  const cursor = collection.find({ name: { $type: 'string' } }, { projection: { _id: 1, name: 1, nameKey: 1 } });
  for await (const row of cursor) {
    const nameKey = normalizedNameKey(row.name);
    if (row.nameKey === nameKey) continue;
    operations.push({ updateOne: { filter: { _id: row._id }, update: { $set: { nameKey } } } });
    if (operations.length >= BATCH_SIZE) await flush();
  }
  await flush();
  return updated;
}

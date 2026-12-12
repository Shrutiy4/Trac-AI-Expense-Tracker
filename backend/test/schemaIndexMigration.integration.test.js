import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const mongoUri = process.env.MONGODB_TEST_URI;

test('explicit schema-index pass creates each model index with automatic indexing disabled', {
  skip: !mongoUri && 'Set MONGODB_TEST_URI to run the isolated Mongo schema-index migration test.',
  timeout: 30_000,
}, async () => {
  const [{ default: mongoose }, { schemaIndexModels }, { createSchemaIndexes }] = await Promise.all([
    import('mongoose'),
    import('../scripts/lib/schema-index-models.js'),
    import('../scripts/lib/create-schema-indexes.js'),
  ]);
  const databaseName = `trac_schema_indexes_${randomUUID().replaceAll('-', '')}`;

  try {
    await mongoose.connect(mongoUri, { dbName: databaseName, autoIndex: false, serverSelectionTimeoutMS: 5_000 });
    for (const model of schemaIndexModels) {
      const collectionExists = await mongoose.connection.db.listCollections({ name: model.collection.name }).hasNext();
      const actualIndexes = collectionExists
        ? await mongoose.connection.db.collection(model.collection.name).indexes()
        : [];
      for (const [keys] of model.schema.indexes()) {
        assert.equal(
          actualIndexes.some((index) => JSON.stringify(index.key) === JSON.stringify(keys)),
          false,
          `${model.modelName} schema index should not be built automatically in this production-mode connection`,
        );
      }
    }

    const completedModels = await createSchemaIndexes(schemaIndexModels);
    assert.equal(completedModels.length, schemaIndexModels.length);

    for (const model of schemaIndexModels) {
      const actualIndexes = await mongoose.connection.db.collection(model.collection.name).indexes();
      for (const [keys, options] of model.schema.indexes()) {
        const actual = actualIndexes.find((index) => JSON.stringify(index.key) === JSON.stringify(keys));
        assert.ok(actual, `${model.modelName} should have index ${JSON.stringify(keys)}`);
        if (options.unique) assert.equal(actual.unique, true, `${model.modelName} unique index must remain unique`);
        if (options.expireAfterSeconds !== undefined) {
          assert.equal(actual.expireAfterSeconds, options.expireAfterSeconds, `${model.modelName} TTL must match its schema`);
        }
        if (options.partialFilterExpression) {
          assert.deepEqual(actual.partialFilterExpression, options.partialFilterExpression, `${model.modelName} partial uniqueness must match its schema`);
        }
      }
    }
  } finally {
    if (mongoose.connection.readyState === 1) {
      try { await mongoose.connection.dropDatabase(); }
      finally { await mongoose.disconnect(); }
    } else if (mongoose.connection.readyState) await mongoose.disconnect();
  }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createSchemaIndexes } from '../scripts/lib/create-schema-indexes.js';
import { schemaIndexModels } from '../scripts/lib/schema-index-models.js';

test('schema index migration registry includes every model module', async () => {
  const modelsDirectory = fileURLToPath(new URL('../src/models/', import.meta.url));
  const modelFiles = (await readdir(modelsDirectory))
    .filter((file) => file.endsWith('.js'))
    .map((file) => file.slice(0, -3))
    .sort();
  const registeredModels = schemaIndexModels.map((model) => model.modelName).sort();

  assert.deepEqual(registeredModels, modelFiles);
  assert.ok(schemaIndexModels.every((model) => model.schema.indexes().length > 0));
});

test('schema index migration creates indexes sequentially for each model', async () => {
  const calls = [];
  const models = ['Expense', 'Income', 'Receipt'].map((modelName) => ({
    modelName,
    async createIndexes() { calls.push(modelName); },
  }));

  const completed = await createSchemaIndexes(models);

  assert.deepEqual(calls, ['Expense', 'Income', 'Receipt']);
  assert.deepEqual(completed, calls);
});

test('schema index migration stops at the first failed model', async () => {
  const calls = [];
  const failure = new Error('unique index has conflicting records');
  const models = [
    { modelName: 'User', async createIndexes() { calls.push('User'); } },
    { modelName: 'Expense', async createIndexes() { calls.push('Expense'); throw failure; } },
    { modelName: 'Income', async createIndexes() { calls.push('Income'); } },
  ];

  await assert.rejects(createSchemaIndexes(models), failure);
  assert.deepEqual(calls, ['User', 'Expense']);
});

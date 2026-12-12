import test from 'node:test';
import assert from 'node:assert/strict';
import { mongoConnectionOptions } from '../src/config/mongoOptions.js';

test('production Mongo connections require indexes to be deployed explicitly', () => {
  assert.deepEqual(mongoConnectionOptions('production'), {
    serverSelectionTimeoutMS: 10_000,
    monitorCommands: true,
    autoIndex: false,
  });
});

test('development and test Mongo connections keep schema auto-indexing', () => {
  assert.equal(mongoConnectionOptions('development').autoIndex, true);
  assert.equal(mongoConnectionOptions('test').autoIndex, true);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createMongoCommandMetrics } from '../src/utils/mongoCommandMetrics.js';

test('Mongo command metrics aggregate safe latency windows without retaining command data', () => {
  const client = new EventEmitter();
  const logs = [];
  const metrics = createMongoCommandMetrics(client, { intervalMs: 60_000, logger: (record) => logs.push(record) });
  client.emit('commandSucceeded', { commandName: 'find', duration: 8, command: { filter: { accountNumber: 'private-123' } } });
  client.emit('commandSucceeded', { commandName: 'find', duration: 20 });
  client.emit('commandFailed', { commandName: 'aggregate', duration: 120, failure: new Error('private query contents') });

  const record = metrics.flush();
  assert.equal(record.event, 'mongodb_command_latency_window');
  assert.deepEqual(record.commands, [
    { command: 'aggregate', count: 1, errors: 1, averageMs: 120, maxMs: 120, bucketsMs: { under10: 0, under50: 0, under100: 0, under500: 1, atLeast500: 0 } },
    { command: 'find', count: 2, errors: 0, averageMs: 14, maxMs: 20, bucketsMs: { under10: 1, under50: 1, under100: 0, under500: 0, atLeast500: 0 } },
  ]);
  assert.equal(JSON.stringify(record).includes('private-123'), false);
  assert.equal(JSON.stringify(record).includes('private query contents'), false);
  assert.deepEqual(logs, [record]);
  metrics.stop();
  assert.equal(client.listenerCount('commandSucceeded'), 0);
  assert.equal(client.listenerCount('commandFailed'), 0);
});

test('Mongo command metrics bound command-name cardinality and discard invalid duration samples', () => {
  const client = new EventEmitter();
  const metrics = createMongoCommandMetrics(client, { intervalMs: 60_000, logger: () => {} });
  for (let index = 0; index < 40; index += 1) client.emit('commandSucceeded', { commandName: `cmd${index}`, duration: index });
  client.emit('commandSucceeded', { commandName: 'find', duration: Number.NaN });
  const record = metrics.flush();
  assert.ok(record.commands.length <= 33);
  assert.ok(record.commands.some((entry) => entry.command === 'other'));
  assert.equal(record.commands.reduce((sum, entry) => sum + entry.count, 0), 40);
  metrics.stop();
});

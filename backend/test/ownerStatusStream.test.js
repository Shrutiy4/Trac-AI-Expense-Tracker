import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { closeOwnerStatusStreams, createOwnerStatusStream } from '../src/services/ownerStatusStream.js';

function responseHarness() {
  const response = new EventEmitter();
  response.headers = {};
  response.output = '';
  response.statusCode = 200;
  response.setHeader = (name, value) => { response.headers[name] = value; };
  response.status = (code) => { response.statusCode = code; return response; };
  response.json = (body) => { response.body = body; return response; };
  response.flushHeaders = () => { response.flushed = true; };
  response.write = (chunk) => { response.output += chunk; return true; };
  response.end = () => { response.ended = true; };
  return response;
}

test('owner status stream refuses another owner before starting an SSE response', async () => {
  let requestedOwner;
  const handler = createOwnerStatusStream({
    isValidId: () => true,
    terminalStatuses: ['COMPLETED'],
    loadStatus: async (_id, owner) => { requestedOwner = owner; return null; },
  });
  const res = responseHarness();
  await handler({ params: { id: 'job-id' }, user: { id: 'other-user' } }, res, (error) => { throw error; });
  assert.equal(requestedOwner, 'other-user');
  assert.equal(res.statusCode, 404);
  assert.equal(res.flushed, undefined);
  assert.equal(res.output, '');
});

test('owner status stream sends state changes and closes on a terminal state', async () => {
  let reads = 0;
  let cleared = false;
  const handler = createOwnerStatusStream({
    isValidId: () => true,
    terminalStatuses: ['COMPLETED', 'FAILED'],
    pollMs: 1,
    setIntervalFn: (callback) => setInterval(callback, 1),
    clearIntervalFn: (timer) => { cleared = true; clearInterval(timer); },
    loadStatus: async (id, userId) => {
      assert.equal(id, 'job-id');
      assert.equal(userId, 'owner-id');
      reads += 1;
      return { id, status: reads === 1 ? 'PROCESSING' : 'COMPLETED' };
    },
  });
  const res = responseHarness();
  await handler({ params: { id: 'job-id' }, user: { id: 'owner-id' } }, res, (error) => { throw error; });
  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('status stream did not close')), 1000);
    const check = setInterval(() => {
      if (!res.ended) return;
      clearTimeout(timeout);
      clearInterval(check);
      resolve();
    }, 2);
  });
  assert.match(res.headers['Content-Type'], /text\/event-stream/);
  assert.match(res.output, /"status":"PROCESSING"/);
  assert.match(res.output, /"status":"COMPLETED"/);
  assert.equal(res.ended, true);
  assert.equal(cleared, true);
});

test('server shutdown closes active status streams and clears their polling timers', async () => {
  let cleared = false;
  const handler = createOwnerStatusStream({
    isValidId: () => true,
    terminalStatuses: ['COMPLETED'],
    setIntervalFn: () => 123,
    clearIntervalFn: (timer) => { cleared = timer === 123; },
    loadStatus: async (id, userId) => ({ id, userId, status: 'PROCESSING' }),
  });
  const res = responseHarness();
  await handler({ params: { id: 'job-id' }, user: { id: 'owner-id' } }, res, (error) => { throw error; });
  assert.equal(res.ended, undefined);
  closeOwnerStatusStreams();
  assert.equal(res.ended, true);
  assert.equal(cleared, true);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { ReadableStream } from 'node:stream/web';
import { followStatusStream } from './statusStream.js';

test('SSE status stream applies progress updates through completion without polling', async () => {
  const encoder = new TextEncoder();
  const chunks = [
    'event: status\ndata: {"id":"csv-id","status":"PROCESSING"}\n\n',
    'event: status\ndata: {"id":"csv-id","status":"COMPLETED"}\n\n',
  ];
  const updates = [];
  const connections = [];
  const completed = await followStatusStream({
    url: '/api/imports/csv/csv-id/events', token: 'access-token', onStatus: (state) => updates.push(state.status), onConnection: (state) => connections.push(state),
    fetchImpl: async (_url, options) => {
      assert.equal(options.headers.Authorization, 'Bearer access-token');
      assert.equal(options.credentials, 'include');
      return { ok: true, status: 200, body: new ReadableStream({ start(controller) { for (const chunk of chunks) controller.enqueue(encoder.encode(chunk)); controller.close(); } }) };
    },
  });
  assert.equal(completed, true);
  assert.deepEqual(updates, ['PROCESSING', 'COMPLETED']);
  assert.deepEqual(connections, [true, false]);
});

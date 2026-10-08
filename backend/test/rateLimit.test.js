import test from 'node:test';
import assert from 'node:assert/strict';
import { rateLimit } from '../src/middleware/rateLimit.js';
import errorHandler from '../src/middleware/errorHandler.js';

function responseRecorder() {
  return {
    headers: {}, statusCode: 200, body: null,
    setHeader(name, value) { this.headers[name] = value; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

function memoryStore() {
  const buckets = new Map();
  const ids = [];
  return {
    ids,
    async consume(bucketId, resetAt, expiresAt) {
      ids.push(bucketId);
      const bucket = buckets.get(bucketId) || { count: 0, resetAt, expiresAt };
      bucket.count += 1;
      buckets.set(bucketId, bucket);
      return bucket;
    },
  };
}

function invoke(middleware, request) {
  const response = responseRecorder();
  let advanced = false;
  let error;
  return middleware(request, response, (nextError) => { advanced = !nextError; error = nextError; })
    .then(() => ({ response, advanced, error }));
}

const request = (userId, route = '/suggestions', path = route) => ({
  baseUrl: '/api/ai', path, route: { path: route }, user: { id: userId }, ip: '127.0.0.1',
});

test('shared rate-limit counter permits the configured count and rejects the next request', async () => {
  const store = memoryStore();
  const middleware = rateLimit({ windowMs: 60_000, max: 2, key: (req) => req.user.id, consume: store.consume, now: () => 60_001 });
  const first = await invoke(middleware, request('user-a'));
  const second = await invoke(middleware, request('user-a'));
  const third = await invoke(middleware, request('user-a'));

  assert.equal(first.advanced, true);
  assert.equal(first.response.headers['RateLimit-Limit'], '2');
  assert.equal(first.response.headers['RateLimit-Remaining'], '1');
  assert.equal(first.response.headers['RateLimit-Reset'], '120');
  assert.equal(second.response.headers['RateLimit-Remaining'], '0');
  assert.equal(third.response.statusCode, 429);
  assert.equal(third.response.body.message, 'Too many requests. Please try again later.');
  assert.equal(third.advanced, false);
});

test('separate middleware instances share a counter and identities do not collide', async () => {
  const store = memoryStore();
  const create = () => rateLimit({ windowMs: 60_000, max: 1, key: (req) => req.user.id, consume: store.consume, now: () => 60_001 });
  const appA = create();
  const appB = create();
  await invoke(appA, request('user-a'));
  const blockedAcrossInstance = await invoke(appB, request('user-a'));
  const isolatedUser = await invoke(appB, request('user-b'));

  assert.equal(blockedAcrossInstance.response.statusCode, 429);
  assert.equal(isolatedUser.advanced, true);
  assert.ok(store.ids.every((id) => /^[a-f\d]{64}$/.test(id)), 'the shared store receives only SHA-256 bucket identifiers');
});

test('window, route, and identity all contribute to the counter key', async () => {
  const store = memoryStore();
  const middleware = rateLimit({ windowMs: 60_000, max: 1, key: (req) => req.user.id, consume: store.consume, now: () => 60_001 });
  await invoke(middleware, request('user-a', '/upload'));
  await invoke(middleware, request('user-a', '/retry'));
  await invoke(middleware, request('user-a', '/upload', '/upload/another-file-id'));
  assert.equal(new Set(store.ids).size, 2, 'the declared route pattern is used instead of the dynamic request path');
  await invoke(middleware, request('user-a', '/upload'));
  assert.equal(new Set(store.ids).size, 2);
});

test('rate limiter fails closed when the shared store is unavailable', async () => {
  const middleware = rateLimit({ windowMs: 60_000, max: 1, consume: async () => { throw new Error('database unavailable'); } });
  const result = await invoke(middleware, request('user-a'));
  assert.equal(result.advanced, false);
  assert.equal(result.error.code, 'RATE_LIMIT_STORE_UNAVAILABLE');
  assert.equal(result.error.status, 503);
  assert.equal(result.error.cause.message, 'database unavailable');
  errorHandler(result.error, { requestId: '00000000-0000-4000-8000-000000000001' }, result.response, () => {});
  assert.equal(result.response.statusCode, 503);
  assert.deepEqual(result.response.body, { message: 'Service temporarily unavailable.', requestId: '00000000-0000-4000-8000-000000000001' });
});

test('rate-limit configuration rejects zero or invalid bounds', () => {
  assert.throws(() => rateLimit({ windowMs: 0, max: 1 }), /positive safe integers/);
  assert.throws(() => rateLimit({ windowMs: 60_000, max: 1.5 }), /positive safe integers/);
});

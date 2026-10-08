import test from 'node:test';
import assert from 'node:assert/strict';
import { getAllowedOrigins, isAllowedOrigin } from '../src/config/allowedOrigins.js';
import requireTrustedOrigin from '../src/middleware/requireTrustedOrigin.js';

test('configured origins are split and trimmed exactly', () => {
  assert.deepEqual(getAllowedOrigins('https://app.example.com, http://localhost:5173'), [
    'https://app.example.com', 'http://localhost:5173',
  ]);
});

test('trusted origin matching requires an exact configured origin', () => {
  const allowed = ['https://app.example.com'];
  assert.equal(isAllowedOrigin('https://app.example.com', allowed), true);
  assert.equal(isAllowedOrigin('https://evil.example.com', allowed), false);
  assert.equal(isAllowedOrigin('https://app.example.com.evil.test', allowed), false);
  assert.equal(isAllowedOrigin(undefined, allowed), false);
});

test('cookie-authenticated state changes reject missing or untrusted origins', () => {
  const previous = process.env.CORS_ORIGINS;
  process.env.CORS_ORIGINS = 'https://app.example.com';
  try {
    for (const origin of [undefined, 'https://attacker.example']) {
      let nextCalled = false;
      const response = { statusCode: 200, body: null, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
      const req = { get: () => origin };
      requireTrustedOrigin(req, response, () => { nextCalled = true; });
      assert.equal(response.statusCode, 403);
      assert.equal(nextCalled, false);
    }
    let nextCalled = false;
    const req = { get: () => 'https://app.example.com' };
    requireTrustedOrigin(req, {}, () => { nextCalled = true; });
    assert.equal(nextCalled, true);
  } finally {
    if (previous === undefined) delete process.env.CORS_ORIGINS;
    else process.env.CORS_ORIGINS = previous;
  }
});

test('configured origin matching supports the React app while rejecting login CSRF origins', () => {
  const origins = getAllowedOrigins('https://app.example.test,http://localhost:5173');
  assert.equal(isAllowedOrigin('https://app.example.test', origins), true);
  assert.equal(isAllowedOrigin('https://attacker.example.test', origins), false);
  assert.equal(isAllowedOrigin(undefined, origins), false);
});

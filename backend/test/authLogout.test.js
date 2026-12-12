import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import RefreshSession from '../src/models/RefreshSession.js';
import { logout } from '../src/controllers/authController.js';

function responseRecorder() {
  return {
    headers: {},
    statusCode: 200,
    setHeader(name, value) { this.headers[name] = value; return this; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
    end() { this.ended = true; return this; },
  };
}

test('logout reports unconfirmed server revocation and clears the refresh cookie', async () => {
  const originalUpdateOne = RefreshSession.updateOne;
  const originalConsoleError = console.error;
  const token = 'unit-test-refresh-token';
  let filterSeen;
  RefreshSession.updateOne = async (filter) => { filterSeen = filter; throw new Error('database unavailable'); };
  console.error = () => {};
  try {
    const res = responseRecorder();
    await logout({ headers: { cookie: `trac_refresh=${token}` }, requestId: '00000000-0000-4000-8000-000000000001' }, res);

    assert.equal(filterSeen.tokenHash, createHash('sha256').update(token).digest('hex'));
    assert.equal(res.statusCode, 503);
    assert.equal(res.body.code, 'SESSION_REVOCATION_UNCONFIRMED');
    assert.match(res.headers['Set-Cookie'], /HttpOnly/);
    assert.match(res.headers['Set-Cookie'], /Max-Age=0/);
  } finally {
    RefreshSession.updateOne = originalUpdateOne;
    console.error = originalConsoleError;
  }
});

test('logout returns no-content after a successful revocation', async () => {
  const originalUpdateOne = RefreshSession.updateOne;
  let called = false;
  RefreshSession.updateOne = async () => { called = true; return { modifiedCount: 1 }; };
  try {
    const res = responseRecorder();
    await logout({ headers: { cookie: 'trac_refresh=unit-test-token' } }, res);
    assert.equal(called, true);
    assert.equal(res.statusCode, 204);
    assert.equal(res.ended, true);
    assert.match(res.headers['Set-Cookie'], /Max-Age=0/);
  } finally {
    RefreshSession.updateOne = originalUpdateOne;
  }
});

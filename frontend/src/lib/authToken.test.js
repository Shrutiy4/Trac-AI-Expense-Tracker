import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { clearAccessToken, getAccessToken, setAccessToken } from './authToken.js';

afterEach(clearAccessToken);

test('access token is available only from the in-memory auth module', () => {
  assert.equal(getAccessToken(), null);
  setAccessToken('short-lived-token');
  assert.equal(getAccessToken(), 'short-lived-token');
  clearAccessToken();
  assert.equal(getAccessToken(), null);
});

test('invalid or empty token values clear the in-memory token', () => {
  setAccessToken('valid-token');
  setAccessToken('');
  assert.equal(getAccessToken(), null);
  setAccessToken(null);
  assert.equal(getAccessToken(), null);
});

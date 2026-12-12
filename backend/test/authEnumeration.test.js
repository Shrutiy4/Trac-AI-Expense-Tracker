import test from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import User from '../src/models/User.js';
import { login, register } from '../src/controllers/authController.js';

function responseRecorder() {
  return {
    statusCode: 200,
    body: undefined,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

test('login performs bcrypt work and returns the same credential error for an unknown identifier', async () => {
  const originalFindOne = User.findOne;
  const originalCompare = bcrypt.compare;
  const compared = [];
  User.findOne = () => ({ select: async () => null });
  bcrypt.compare = async (...args) => { compared.push(args); return false; };
  const originalSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'test-secret-that-is-long-enough-for-authentication';
  try {
    const response = responseRecorder();
    await login({ body: { identifier: 'missing@example.test', password: 'valid-length-password' } }, response);
    assert.equal(response.statusCode, 401);
    assert.deepEqual(response.body, { message: 'Invalid username/email or password.' });
    assert.equal(compared.length, 1);
    assert.equal(compared[0][0], 'valid-length-password');
    assert.match(compared[0][1], /^\$2b\$10\$/);
  } finally {
    User.findOne = originalFindOne;
    bcrypt.compare = originalCompare;
    if (originalSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalSecret;
  }
});

test('registration does not disclose whether a duplicate username or email matched', async () => {
  const originalFindOne = User.findOne;
  const originalSecret = process.env.JWT_SECRET;
  User.findOne = async () => ({ username: 'taken', email: 'private@example.test' });
  process.env.JWT_SECRET = 'test-secret-that-is-long-enough-for-authentication';
  try {
    const response = responseRecorder();
    await register({ body: { username: 'taken', email: 'new@example.test', password: 'valid-length-password' } }, response);
    assert.equal(response.statusCode, 409);
    assert.deepEqual(response.body, { message: 'An account already uses that username or email.' });
  } finally {
    User.findOne = originalFindOne;
    if (originalSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalSecret;
  }
});

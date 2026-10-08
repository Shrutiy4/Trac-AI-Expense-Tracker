import test from 'node:test';
import assert from 'node:assert/strict';
import { safeErrorRecord } from '../src/utils/safeLogger.js';

test('safe error records keep operational type and request ID but omit messages and stack data', () => {
  const error = Object.assign(new Error('private account number and query contents'), { code: 11000 });
  const record = safeErrorRecord('database_failure', error, '123e4567-e89b-12d3-a456-426614174000');
  assert.deepEqual(record, {
    level: 'error', event: 'database_failure', errorType: 'Error',
    requestId: '123e4567-e89b-12d3-a456-426614174000', errorCode: 11000,
  });
  assert.equal(JSON.stringify(record).includes(error.message), false);
});

test('safe error records omit malformed request IDs and nonnumeric error codes', () => {
  assert.deepEqual(safeErrorRecord('failure', { name: 'Bad Error', code: 'mongodb://secret' }, 'unsafe'), {
    level: 'error', event: 'failure', errorType: 'Error',
  });
});

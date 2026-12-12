import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import Receipt from '../src/models/Receipt.js';
import { deleteReceipt } from '../src/controllers/receiptController.js';

function responseRecorder() {
  return {
    statusCode: 200,
    headers: {},
    setHeader(name, value) { this.headers[name] = value; return this; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
    end() { this.ended = true; return this; },
  };
}

test('receipt file deletion failure becomes visible and retryable instead of remaining stuck as DELETING', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'trac-receipt-delete-test-'));
  const filePath = path.join(directory, 'non-empty');
  await mkdir(filePath);
  await writeFile(path.join(filePath, 'preserve.txt'), 'test data');
  const originalFindOneAndUpdate = Receipt.findOneAndUpdate;
  const originalUpdateOne = Receipt.updateOne;
  const originalConsoleError = console.error;
  const calls = [];
  Receipt.findOneAndUpdate = (filter, update) => {
    calls.push({ filter, update });
    return { select: async () => ({ _id: '507f1f77bcf86cd799439011', filePath, status: 'DELETING' }) };
  };
  Receipt.updateOne = async (filter, update) => { calls.push({ filter, update }); return { modifiedCount: 1 }; };
  console.error = () => {};
  try {
    const res = responseRecorder();
    await deleteReceipt({ params: { id: '507f1f77bcf86cd799439011' }, user: { id: '507f1f77bcf86cd799439012' }, requestId: '00000000-0000-4000-8000-000000000001' }, res);

    assert.equal(res.statusCode, 503);
    assert.equal(res.body.message, 'Receipt file could not be removed. Retry deletion later.');
    assert.ok(calls[0].filter.status.$in.includes('DELETE_FAILED'));
    assert.deepEqual(calls[1].update.$set, {
      status: 'DELETE_FAILED',
      deletionError: 'Receipt file could not be removed. Retry deletion later.',
    });
  } finally {
    Receipt.findOneAndUpdate = originalFindOneAndUpdate;
    Receipt.updateOne = originalUpdateOne;
    console.error = originalConsoleError;
    await rm(directory, { recursive: true, force: true });
  }
});

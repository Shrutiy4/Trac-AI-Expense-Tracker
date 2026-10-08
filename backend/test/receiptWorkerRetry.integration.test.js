import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const mongoUri = process.env.MONGODB_TEST_URI;

test('receipt worker schedules transient OCR retry and permanently fails non-retryable OCR errors', {
  skip: !mongoUri && 'Set MONGODB_TEST_URI to run isolated Mongo-backed OCR worker tests.',
  timeout: 30_000,
}, async () => {
  const [{ default: mongoose }, { default: User }, { default: Receipt }, { startReceiptWorker }, { OcrProviderError }] = await Promise.all([
    import('mongoose'), import('../src/models/User.js'), import('../src/models/Receipt.js'), import('../src/workers/receiptWorker.js'), import('../src/services/receiptOcr.js'),
  ]);

  let user;
  let workerPromise;
  let tempDirectory;
  const workerController = new AbortController();
  const receiptIds = [];
  try {
    await mongoose.connect(mongoUri, { dbName: 'trac_receipt_retry_test', serverSelectionTimeoutMS: 5000 });
    await Promise.all([User.init(), Receipt.init()]);
    user = await User.create({ username: `ocr_${Date.now()}`, email: `ocr_${Date.now()}@example.test`, password: 'test-only-hash' });
    tempDirectory = await mkdtemp(path.join(os.tmpdir(), 'trac-ocr-worker-test-'));
    const imageBytes = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0]);
    const retryPath = path.join(tempDirectory, 'retry.png');
    const permanentPath = path.join(tempDirectory, 'permanent.png');
    await Promise.all([writeFile(retryPath, imageBytes), writeFile(permanentPath, imageBytes)]);
    const retryReceipt = await Receipt.create({ user: user._id, originalName: 'retry.png', mimeType: 'image/png', filePath: retryPath, fileSize: imageBytes.length, status: 'UPLOADED', nextAttemptAt: new Date() });
    const permanentReceipt = await Receipt.create({ user: user._id, originalName: 'permanent.png', mimeType: 'image/png', filePath: permanentPath, fileSize: imageBytes.length, status: 'UPLOADED', attempts: 2, nextAttemptAt: new Date() });
    receiptIds.push(retryReceipt._id, permanentReceipt._id);

    workerPromise = startReceiptWorker({
      signal: workerController.signal,
      requestPrediction: async (filePath) => {
        if (filePath.endsWith('permanent.png')) throw new OcrProviderError('Invalid provider request.', { retryable: false });
        throw new OcrProviderError('Temporary provider failure.', { retryable: true });
      },
    });

    const deadline = Date.now() + 10_000;
    let retryState;
    let permanentState;
    while (Date.now() < deadline) {
      [retryState, permanentState] = await Promise.all([
        Receipt.findById(retryReceipt._id).select('+filePath').lean(),
        Receipt.findById(permanentReceipt._id).select('+filePath').lean(),
      ]);
      if (retryState.attempts >= 1 && permanentState.status === 'FAILED') break;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    assert.equal(retryState.status, 'UPLOADED', 'transient provider failure returns to retryable state');
    assert.equal(retryState.attempts, 1);
    assert.ok(retryState.nextAttemptAt.getTime() > Date.now(), 'retry is scheduled in the future with backoff');
    assert.equal(retryState.lastError, 'OCR provider temporarily unavailable; retry scheduled.');
    assert.equal(permanentState.status, 'FAILED', 'permanent provider failure is not retried');
    assert.equal(permanentState.attempts, 3, 'maximum provider attempts are enforced');
    assert.equal(permanentState.lastError, 'Invalid provider request.');
  } finally {
    workerController.abort();
    if (workerPromise) await workerPromise;
    if (receiptIds.length) await Receipt.deleteMany({ _id: { $in: receiptIds } });
    if (tempDirectory) await rm(tempDirectory, { recursive: true, force: true });
    if (user?._id) await User.deleteOne({ _id: user._id });
    if (mongoose.connection.readyState) await mongoose.disconnect();
  }
});

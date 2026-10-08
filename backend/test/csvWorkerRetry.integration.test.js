import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const mongoUri = process.env.MONGODB_TEST_URI;

test('CSV worker retries transient failures, preserves partial progress, and stops after maximum attempts', {
  skip: !mongoUri && 'Set MONGODB_TEST_URI to run isolated Mongo-backed CSV worker tests.',
  timeout: 30_000,
}, async () => {
  const [{ default: mongoose }, { default: User }, { default: CsvImport }, { startCsvImportWorker }] = await Promise.all([
    import('mongoose'), import('../src/models/User.js'), import('../src/models/CsvImport.js'), import('../src/workers/csvImportWorker.js'),
  ]);
  let user;
  let workerPromise;
  let directory;
  const jobIds = [];
  const paths = [];
  const controller = new AbortController();
  const calls = new Map();
  try {
    await mongoose.connect(mongoUri, { dbName: 'trac_csv_retry_test', serverSelectionTimeoutMS: 5000 });
    await Promise.all([User.init(), CsvImport.init()]);
    user = await User.create({ username: `csvretry_${Date.now()}`, email: `csvretry_${Date.now()}@example.test`, password: 'test-only-hash' });
    directory = await mkdtemp(path.join(os.tmpdir(), 'trac-csv-retry-test-'));
    const olderPath = path.join(directory, 'transient.csv');
    const exhaustedPath = path.join(directory, 'exhausted.csv');
    paths.push(olderPath, exhaustedPath);
    await Promise.all([writeFile(olderPath, 'temporary test file'), writeFile(exhaustedPath, 'temporary test file')]);
    const now = Date.now();
    const transientJob = await CsvImport.create({
      user: user._id, originalName: 'transient.csv', filePath: olderPath, mapping: { dateIndex: 0 }, currency: 'INR',
      status: 'QUEUED', nextAttemptAt: new Date(), createdAt: new Date(now - 120_000),
    });
    const exhaustedJob = await CsvImport.create({
      user: user._id, originalName: 'exhausted.csv', filePath: exhaustedPath, mapping: { dateIndex: 0 }, currency: 'INR',
      status: 'QUEUED', attempts: 2, nextAttemptAt: new Date(), createdAt: new Date(now - 60_000),
    });
    jobIds.push(transientJob._id, exhaustedJob._id);

    const runImport = async (_filePath, _userId, _mapping, _currency, { importId, onProgress }) => {
      const count = (calls.get(importId) || 0) + 1;
      calls.set(importId, count);
      if (String(importId) === String(transientJob._id) && count === 1) {
        await onProgress({ totalRows: 1, created: 1, imported: 1, duplicates: 0, likelyDuplicates: 0, failed: 0, failedRows: [], failedRowsTruncated: false });
        const error = new Error('simulated primary transition');
        error.name = 'MongoServerSelectionError';
        throw error;
      }
      if (String(importId) === String(exhaustedJob._id)) {
        const error = new Error('simulated primary transition');
        error.name = 'MongoServerSelectionError';
        throw error;
      }
      return { totalRows: 1, created: 1, imported: 1, duplicates: 0, likelyDuplicates: 0, failed: 0, failedRows: [], failedRowsTruncated: false };
    };
    workerPromise = startCsvImportWorker({ signal: controller.signal, runImport });

    const deadline = Date.now() + 12_000;
    let transientState;
    let exhaustedState;
    let retryScheduleObserved = false;
    while (Date.now() < deadline) {
      [transientState, exhaustedState] = await Promise.all([
        CsvImport.findById(transientJob._id).lean(),
        CsvImport.findById(exhaustedJob._id).lean(),
      ]);
      if (transientState.status === 'QUEUED' && transientState.attempts === 1) {
        retryScheduleObserved = true;
        const persistedDelay = transientState.nextAttemptAt.getTime() - transientState.updatedAt.getTime();
        assert.ok(persistedDelay >= 1_500 && persistedDelay <= 2_500, `transient failure persists the expected first backoff (${persistedDelay} ms)`);
        assert.equal(transientState.result.created, 1, 'completed batch progress survives while the job is requeued');
      }
      if (transientState.status === 'COMPLETED' && exhaustedState.status === 'FAILED') break;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    assert.equal(retryScheduleObserved, true, 'test observed the intermediate scheduled-retry state');
    assert.equal(transientState.status, 'COMPLETED', 'transient job succeeds on its next attempt');
    assert.equal(transientState.attempts, 2);
    assert.equal(transientState.result.created, 1, 'retry result reflects the committed row after partial progress');
    assert.equal(exhaustedState.status, 'FAILED', 'job becomes terminal when its third attempt fails');
    assert.equal(exhaustedState.attempts, 3);
    assert.match(exhaustedState.lastError, /required data dependency/i);
    assert.equal(calls.get(String(transientJob._id)), 2);
    assert.equal(calls.get(String(exhaustedJob._id)), 1);
    await assert.rejects(readFile(olderPath), { code: 'ENOENT' }, 'completed job removes its source file');
    await assert.rejects(readFile(exhaustedPath), { code: 'ENOENT' }, 'terminal failure removes its source file');
  } finally {
    controller.abort();
    if (workerPromise) await workerPromise;
    if (jobIds.length) await CsvImport.deleteMany({ _id: { $in: jobIds } });
    if (directory) await rm(directory, { recursive: true, force: true });
    if (user?._id) await User.deleteOne({ _id: user._id });
    if (mongoose.connection.readyState) await mongoose.disconnect();
  }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { unlink } from 'node:fs/promises';

const mongoUri = process.env.MONGODB_TEST_URI;

test('authenticated CSV upload is claimed by the worker and persists normalized expense and income results', {
  skip: !mongoUri && 'Set MONGODB_TEST_URI to run isolated Mongo-backed CSV lifecycle tests.',
  timeout: 30_000,
}, async () => {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'integration-test-only-secret-do-not-reuse';
  const [{ default: express }, { default: mongoose }, { default: jwt }, { default: User }, { default: Expense }, { default: Income }, { default: CsvImport }, { default: csvRoutes }, { startCsvImportWorker }] = await Promise.all([
    import('express'), import('mongoose'), import('jsonwebtoken'), import('../src/models/User.js'), import('../src/models/Expense.js'), import('../src/models/Income.js'), import('../src/models/CsvImport.js'), import('../src/routes/csvRoutes.js'), import('../src/workers/csvImportWorker.js'),
  ]);

  let server;
  let user;
  let workerPromise;
  const uploadedJobIds = [];
  const workerController = new AbortController();
  try {
    await mongoose.connect(mongoUri, { dbName: 'trac_csv_worker_test', serverSelectionTimeoutMS: 5000 });
    await Promise.all([User.init(), Expense.init(), Income.init(), CsvImport.init()]);
    user = await User.create({ username: `csv_${Date.now()}`, email: `csv_${Date.now()}@example.test`, password: 'test-only-hash' });

    const app = express();
    app.use(express.json());
    app.use('/api/imports/csv', csvRoutes);
    server = createServer(app);
    await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
    const token = jwt.sign({ id: String(user._id) }, process.env.JWT_SECRET, { algorithm: 'HS256', expiresIn: '1m' });
    const csv = [
      'Date,Description,Amount,Category',
      '07/10/2026,UPI-SWIGGY-ORDER1,450,Food',
      '07/10/2026,SWIGGY LTD*ORDER1,450,Food',
      '06/10/2026,SALARY ACME,-10000,Other',
    ].join('\n');
    const form = new FormData();
    form.append('file', new Blob([csv], { type: 'text/csv' }), 'statement.csv');
    form.append('mapping', JSON.stringify({ dateIndex: 0, descriptionIndex: 1, amountIndex: 2, categoryIndex: 3, dateFormat: 'DMY', positiveDirection: 'DEBIT' }));

    const accepted = await fetch(`http://127.0.0.1:${server.address().port}/api/imports/csv/import`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: form,
    });
    const acceptedBody = await accepted.json();
    assert.equal(accepted.status, 202, `valid mapped upload is accepted asynchronously: ${acceptedBody.message}`);
    uploadedJobIds.push(acceptedBody.id);
    assert.equal(acceptedBody.status, 'QUEUED');

    workerPromise = startCsvImportWorker({ signal: workerController.signal });
    const deadline = Date.now() + 15_000;
    let job;
    while (Date.now() < deadline) {
      job = await CsvImport.findById(acceptedBody.id).select('+filePath').lean();
      if (job?.status === 'COMPLETED' || job?.status === 'FAILED') break;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    assert.equal(job?.status, 'COMPLETED', `CSV worker completes the import${job?.lastError ? `: ${job.lastError}` : ''}`);
    assert.equal(job.result.created, 2, 'one expense and one income are created');
    assert.equal(job.result.duplicates, 1, 'canonical matching skips the repeated expense row');
    assert.equal(await Expense.countDocuments({ user: user._id }), 1);
    assert.equal(await Income.countDocuments({ user: user._id }), 1);
    assert.ok(await Expense.exists({ user: user._id, normalizedMerchant: 'swiggy', currency: 'INR' }));
    assert.ok(await Income.exists({ user: user._id, amount: 10000, source: 'Other', currency: 'INR' }));

    const invalidForm = new FormData();
    invalidForm.append('file', new Blob([csv], { type: 'text/csv' }), 'invalid-mapping.csv');
    invalidForm.append('mapping', JSON.stringify({ dateIndex: 99, descriptionIndex: 1, amountIndex: 2, dateFormat: 'DMY' }));
    const invalidAccepted = await fetch(`http://127.0.0.1:${server.address().port}/api/imports/csv/import`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: invalidForm,
    });
    assert.equal(invalidAccepted.status, 202, 'well-formed upload is queued even if the user mapping is invalid');
    const invalidJob = await invalidAccepted.json();
    uploadedJobIds.push(invalidJob.id);
    const failedDeadline = Date.now() + 10_000;
    let failedJob;
    while (Date.now() < failedDeadline) {
      failedJob = await CsvImport.findById(invalidJob.id).lean();
      if (failedJob?.status === 'COMPLETED' || failedJob?.status === 'FAILED') break;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    assert.equal(failedJob?.status, 'FAILED', 'worker marks invalid mapping as failed');
    assert.equal(failedJob.lastError, 'Choose a valid date column.', 'job exposes the known input error for user correction');
    assert.doesNotMatch(failedJob.lastError, /private|uploads|database/i, 'job does not leak infrastructure details');
  } finally {
    workerController.abort();
    if (workerPromise) await workerPromise;
    if (server?.listening) await new Promise((resolve) => server.close(resolve));
    if (uploadedJobIds.length) {
      const jobs = await CsvImport.find({ _id: { $in: uploadedJobIds } }).select('+filePath').lean().catch(() => []);
      await Promise.all(jobs.map((job) => job.filePath ? unlink(job.filePath).catch(() => {}) : Promise.resolve()));
      await CsvImport.deleteMany({ _id: { $in: uploadedJobIds } });
    }
    if (user?._id) {
      await Promise.all([
        Expense.deleteMany({ user: user._id }),
        Income.deleteMany({ user: user._id }),
        User.deleteOne({ _id: user._id }),
      ]);
    }
    if (mongoose.connection.readyState) await mongoose.disconnect();
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  }
});

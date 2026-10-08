import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm, unlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const mongoUri = process.env.MONGODB_TEST_URI;

test('authenticated financial routes reject bad tokens and isolate expense, income, goal, receipt, and CSV records', {
  skip: !mongoUri && 'Set MONGODB_TEST_URI to run isolated Mongo-backed authorization tests.',
  timeout: 30_000,
}, async () => {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'integration-test-only-secret-do-not-reuse';
  const [{ default: express }, { default: mongoose }, { default: jwt }, { default: User }, { default: Expense }, { default: Income }, { default: Goal }, { default: Receipt }, { default: CsvImport }, { default: expenseRoutes }, { default: incomeRoutes }, { default: goalRoutes }, { default: receiptRoutes }, { default: csvRoutes }] = await Promise.all([
    import('express'), import('mongoose'), import('jsonwebtoken'),
    import('../src/models/User.js'), import('../src/models/Expense.js'), import('../src/models/Income.js'), import('../src/models/Goal.js'), import('../src/models/Receipt.js'), import('../src/models/CsvImport.js'),
    import('../src/routes/expenseRoutes.js'), import('../src/routes/incomeRoutes.js'), import('../src/routes/goalRoutes.js'), import('../src/routes/ocrRoutes.js'), import('../src/routes/csvRoutes.js'),
  ]);

  let server;
  let owner;
  let otherUser;
  let expense;
  let income;
  let goal;
  let receipt;
  let acceptedReceiptId;
  let acceptedReceiptPath;
  let csvImport;
  let tempDirectory;
  try {
    await mongoose.connect(mongoUri, { dbName: 'trac_integration_test', serverSelectionTimeoutMS: 5000 });
    owner = await User.create({ username: `owner_${Date.now()}`, email: `owner_${Date.now()}@example.test`, password: 'test-only-hash' });
    otherUser = await User.create({ username: `other_${Date.now()}`, email: `other_${Date.now()}@example.test`, password: 'test-only-hash' });
    expense = await Expense.create({ user: owner._id, title: 'Owner expense', amount: 12, currency: 'INR', date: new Date(), dedupFingerprint: `test-${owner.id}` });
    income = await Income.create({ user: owner._id, title: 'Owner income', amount: 20, currency: 'INR', date: new Date(), dedupFingerprint: `test-income-${owner.id}` });
    goal = await Goal.create({ user: owner._id, title: 'Owner goal', targetAmount: 100, savedAmount: 10, deadline: new Date(Date.now() + 86_400_000), currency: 'INR' });
    tempDirectory = await mkdtemp(path.join(os.tmpdir(), 'trac-auth-test-'));
    const receiptPath = path.join(tempDirectory, 'receipt.jpg');
    await writeFile(receiptPath, 'test image evidence');
    receipt = await Receipt.create({ user: owner._id, originalName: 'receipt.jpg', mimeType: 'image/jpeg', filePath: receiptPath, fileSize: 19, status: 'FAILED' });
    csvImport = await CsvImport.create({ user: owner._id, originalName: 'statement.csv', filePath: path.join(tempDirectory, 'statement.csv'), mapping: { dateIndex: 0 }, currency: 'INR', status: 'FAILED' });

    const app = express();
    app.use(express.json());
    app.use('/api/expenses', expenseRoutes);
    app.use('/api/income', incomeRoutes);
    app.use('/api/goals', goalRoutes);
    app.use('/api/ocr', receiptRoutes);
    app.use('/api/imports/csv', csvRoutes);
    server = createServer(app);
    await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
    const baseUrl = `http://127.0.0.1:${server.address().port}`;
    const tokenFor = (user, expiresIn = '1m') => jwt.sign({ id: String(user._id) }, process.env.JWT_SECRET, { algorithm: 'HS256', expiresIn });
    const request = (path, { token, ...init } = {}) => fetch(`${baseUrl}${path}`, {
      ...init,
      headers: { ...(init.body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}), ...init.headers },
    });

    assert.equal((await request(`/api/expenses/${expense.id}`)).status, 401, 'missing access token');
    assert.equal((await request(`/api/expenses/${expense.id}`, { token: 'not-a-jwt' })).status, 401, 'invalid access token');
    assert.equal((await request(`/api/expenses/${expense.id}`, { token: tokenFor(owner, -1) })).status, 401, 'expired access token');
    assert.equal((await request(`/api/expenses/${expense.id}`, { token: tokenFor(owner) })).status, 200, 'record owner can read their expense');

    const unauthorizedReceipt = new FormData();
    unauthorizedReceipt.append('document', new Blob(['not an image'], { type: 'image/jpeg' }), 'receipt.jpg');
    const unauthenticatedUpload = await fetch(`${baseUrl}/api/ocr/upload`, { method: 'POST', body: unauthorizedReceipt });
    assert.equal(unauthenticatedUpload.status, 401, 'receipt upload requires authentication before multipart handling');

    const spoofedReceipt = new FormData();
    spoofedReceipt.append('document', new Blob(['not an image'], { type: 'image/jpeg' }), 'receipt.jpg');
    const rejectedReceipt = await fetch(`${baseUrl}/api/ocr/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenFor(owner)}` },
      body: spoofedReceipt,
    });
    assert.equal(rejectedReceipt.status, 400, 'receipt upload rejects MIME-spoofed file contents');
    assert.match((await rejectedReceipt.json()).message, /contents do not match/i, 'request passes multipart parsing and fails at byte-signature validation');
    assert.equal(await Receipt.countDocuments({ user: owner._id }), 1, 'rejected upload does not create a receipt record');

    const validReceipt = new FormData();
    validReceipt.append('document', new Blob([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0])], { type: 'image/png' }), 'receipt.png');
    const acceptedReceipt = await fetch(`${baseUrl}/api/ocr/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenFor(owner)}` },
      body: validReceipt,
    });
    assert.equal(acceptedReceipt.status, 202, 'one-file receipt multipart form is accepted');
    const acceptedReceiptBody = await acceptedReceipt.json();
    acceptedReceiptId = acceptedReceiptBody.receipt.id;
    assert.equal(acceptedReceiptBody.receipt.status, 'UPLOADED', 'receipt is persisted for asynchronous processing');
    const acceptedReceiptDocument = await Receipt.findOne({ _id: acceptedReceiptId, user: owner._id }).select('+filePath');
    acceptedReceiptPath = acceptedReceiptDocument.filePath;

    const malformedCsv = new FormData();
    malformedCsv.append('file', new Blob([new Uint8Array([65, 0, 66])], { type: 'text/csv' }), 'statement.csv');
    const rejectedCsv = await fetch(`${baseUrl}/api/imports/csv/preview`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenFor(owner)}` },
      body: malformedCsv,
    });
    assert.equal(rejectedCsv.status, 400, 'binary content disguised as CSV is rejected');
    assert.match((await rejectedCsv.json()).message, /binary data/i, 'parser returns a safe validation explanation');

    const otherToken = tokenFor(otherUser);
    assert.equal((await request(`/api/expenses/${expense.id}`, { token: otherToken })).status, 404, 'expense IDOR is indistinguishable from missing');
    assert.equal((await request(`/api/income/${income.id}`, { token: otherToken, method: 'DELETE' })).status, 404, 'income IDOR cannot delete');
    assert.equal((await request(`/api/goals/${goal.id}`, { token: otherToken, method: 'DELETE' })).status, 404, 'goal IDOR cannot delete');
    assert.equal((await request(`/api/ocr/${receipt.id}`, { token: otherToken })).status, 404, 'receipt IDOR cannot read');
    assert.equal((await request(`/api/ocr/${receipt.id}`, { token: otherToken, method: 'DELETE' })).status, 404, 'receipt IDOR cannot delete');
    assert.equal(await readFile(receipt.filePath, 'utf8'), 'test image evidence', 'foreign receipt deletion leaves the private file untouched');
    assert.equal((await request(`/api/imports/csv/${csvImport.id}`, { token: otherToken })).status, 404, 'CSV import IDOR cannot read');
    const otherImports = await request('/api/imports/csv?limit=10', { token: otherToken });
    assert.deepEqual((await otherImports.json()).items, [], 'CSV history is owner-scoped');
    assert.ok(await Income.exists({ _id: income._id, user: owner._id }), 'foreign income remains intact');
    assert.ok(await Goal.exists({ _id: goal._id, user: owner._id }), 'foreign goal remains intact');
  } finally {
    if (server?.listening) await new Promise((resolve) => server.close(resolve));
    if (acceptedReceiptPath) await unlink(acceptedReceiptPath).catch(() => {});
    const userIds = [owner?._id, otherUser?._id].filter(Boolean);
    if (userIds.length) {
      await Promise.all([
        Expense.deleteMany({ user: { $in: userIds } }),
        Income.deleteMany({ user: { $in: userIds } }),
        Goal.deleteMany({ user: { $in: userIds } }),
        Receipt.deleteMany({ user: { $in: userIds } }),
        CsvImport.deleteMany({ user: { $in: userIds } }),
        User.deleteMany({ _id: { $in: userIds } }),
      ]);
    }
    if (tempDirectory) await rm(tempDirectory, { recursive: true, force: true });
    if (mongoose.connection.readyState) await mongoose.disconnect();
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  }
});

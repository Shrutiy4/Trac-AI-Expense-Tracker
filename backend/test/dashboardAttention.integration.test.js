import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';

const mongoUri = process.env.MONGODB_TEST_URI;

test('attention feed returns only owner-scoped unresolved transactions and import jobs', {
  skip: !mongoUri && 'Set MONGODB_TEST_URI to run Mongo-backed dashboard attention integration tests.',
  timeout: 20_000,
}, async () => {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'attention-integration-secret-not-for-production';
  const [{ default: express }, { default: mongoose }, { default: jwt }, { default: User }, { default: Expense }, { default: Income }, { default: CsvImport }, { default: Receipt }, { default: dashboardRoutes }, { default: userRoutes }] = await Promise.all([
    import('express'), import('mongoose'), import('jsonwebtoken'), import('../src/models/User.js'), import('../src/models/Expense.js'), import('../src/models/Income.js'), import('../src/models/CsvImport.js'), import('../src/models/Receipt.js'), import('../src/routes/dashboardRoutes.js'), import('../src/routes/userSettingsRoutes.js'),
  ]);
  let server;
  let owner;
  let other;
  try {
    await mongoose.connect(mongoUri, { dbName: 'trac_integration_test', serverSelectionTimeoutMS: 5000 });
    const unique = randomUUID().replaceAll('-', '');
    owner = await User.create({ username: `attn_${unique.slice(0, 20)}`, email: `attn_${unique}@example.test`, password: 'test-only-hash', notificationsEnabled: true });
    other = await User.create({ username: `other_${unique.slice(0, 20)}`, email: `other_${unique}@example.test`, password: 'test-only-hash' });
    const now = new Date();
    await Expense.create([{ user: owner._id, title: 'Review expense', amount: 20, needsReview: true }, { user: other._id, title: 'Foreign review', amount: 20, needsReview: true }]);
    await Income.create([{ user: owner._id, title: 'Review income', amount: 20, source: 'Salary', date: now, needsReview: true }, { user: other._id, title: 'Foreign income', amount: 20, source: 'Salary', date: now, needsReview: true }]);
    await CsvImport.create([{ user: owner._id, originalName: 'bank.csv', filePath: 'test-only', mapping: {}, currency: 'INR', status: 'FAILED' }, { user: other._id, originalName: 'other.csv', filePath: 'test-only', mapping: {}, currency: 'INR', status: 'FAILED' }]);
    const receipt = (user, status) => ({ user, originalName: `${status}.png`, mimeType: 'image/png', filePath: 'test-only', fileSize: 100, status, extracted: { currency: 'INR' } });
    await Receipt.create([receipt(owner._id, 'PROCESSED'), receipt(owner._id, 'FAILED'), receipt(owner._id, 'DELETE_FAILED'), receipt(owner._id, 'DELETING'), receipt(other._id, 'PROCESSED')]);

    const app = express(); app.use(express.json()); app.use('/api/dashboard', dashboardRoutes); app.use('/api/user', userRoutes);
    server = createServer(app);
    await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
    const baseUrl = `http://127.0.0.1:${server.address().port}/api/dashboard/attention`;
    const token = jwt.sign({ id: String(owner._id) }, process.env.JWT_SECRET, { algorithm: 'HS256', expiresIn: '1m' });
    assert.equal((await fetch(baseUrl)).status, 401);
    const response = await fetch(baseUrl, { headers: { Authorization: `Bearer ${token}` } });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.enabled, true);
    assert.equal(result.count, 7);
    assert.deepEqual(result.items.map(({ type, count }) => [type, count]), [
      ['TRANSACTION_REVIEW', 2], ['CSV_FAILED', 1], ['RECEIPT_REVIEW', 1], ['RECEIPT_FAILED', 1], ['RECEIPT_DELETE_FAILED', 2],
    ]);
    assert.equal(result.items.find(({ type }) => type === 'CSV_FAILED').latestFile, 'bank.csv');
    assert.ok(result.items.every((item) => typeof item.href === 'string'));

    const preferenceResponse = await fetch(`${baseUrl.replace('/dashboard/attention', '/user/settings/notifications')}`, { method: 'PUT', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ enabled: false }) });
    assert.equal(preferenceResponse.status, 200);
    assert.equal((await preferenceResponse.json()).enabled, false);
    const updatedFeed = await fetch(baseUrl, { headers: { Authorization: `Bearer ${token}` } });
    assert.equal((await updatedFeed.json()).enabled, false);
    const invalidPreference = await fetch(`${baseUrl.replace('/dashboard/attention', '/user/settings/notifications')}`, { method: 'PUT', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ enabled: 'false' }) });
    assert.equal(invalidPreference.status, 400);
  } finally {
    if (server?.listening) await new Promise((resolve) => server.close(resolve));
    const ids = [owner?._id, other?._id].filter(Boolean);
    if (ids.length) await Promise.all([Expense.deleteMany({ user: { $in: ids } }), Income.deleteMany({ user: { $in: ids } }), CsvImport.deleteMany({ user: { $in: ids } }), Receipt.deleteMany({ user: { $in: ids } }), User.deleteMany({ _id: { $in: ids } })]);
    if (mongoose.connection.readyState) await mongoose.disconnect();
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  }
});

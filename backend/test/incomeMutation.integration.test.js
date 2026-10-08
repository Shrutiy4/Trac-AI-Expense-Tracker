import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';

const mongoUri = process.env.MONGODB_TEST_URI;

test('income edit and review routes enforce ownership and protect ingestion metadata', {
  skip: !mongoUri && 'Set MONGODB_TEST_URI to run Mongo-backed income mutation tests.',
  timeout: 20_000,
}, async () => {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'income-mutation-integration-secret';
  const [{ default: express }, { default: mongoose }, { default: jwt }, { default: User }, { default: Income }, { default: incomeRoutes }] = await Promise.all([
    import('express'), import('mongoose'), import('jsonwebtoken'), import('../src/models/User.js'), import('../src/models/Income.js'), import('../src/routes/incomeRoutes.js'),
  ]);
  let server;
  let owner;
  let foreignUser;
  let income;
  try {
    await mongoose.connect(mongoUri, { dbName: 'trac_integration_test', serverSelectionTimeoutMS: 5000 });
    const unique = randomUUID().replaceAll('-', '');
    owner = await User.create({ username: `inc_${unique.slice(0, 20)}`, email: `inc_${unique}@example.test`, password: 'test-only-hash' });
    foreignUser = await User.create({ username: `other_${unique.slice(0, 18)}`, email: `other_${unique}@example.test`, password: 'test-only-hash' });
    income = await Income.create({ user: owner._id, title: 'Freelance payment', amount: 450, currency: 'INR', source: 'Freelance', ingestionSource: 'CSV', needsReview: true, dedupFingerprint: `income-mutation-${unique}` });
    const app = express();
    app.use(express.json());
    app.use('/api/income', incomeRoutes);
    server = createServer(app);
    await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
    const baseUrl = `http://127.0.0.1:${server.address().port}/api/income/${income.id}`;
    const tokenFor = (user) => jwt.sign({ id: String(user._id) }, process.env.JWT_SECRET, { algorithm: 'HS256', expiresIn: '1m' });
    const send = (token, method, suffix = '', body) => fetch(`${baseUrl}${suffix}`, {
      method,
      headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });

    assert.equal((await send(tokenFor(foreignUser), 'PATCH', '', { amount: 1 })).status, 404);
    assert.equal((await send(tokenFor(foreignUser), 'PATCH', '/review')).status, 404);
    const edited = await send(tokenFor(owner), 'PATCH', '', {
      amount: 500, currency: 'USD', user: String(foreignUser._id), needsReview: false,
      ingestionSource: 'MANUAL', dedupFingerprint: 'attacker-selected', idempotencyKeyHash: 'attacker-selected',
    });
    assert.equal(edited.status, 200);
    const stored = await Income.findById(income._id).select('+dedupFingerprint +idempotencyKeyHash').lean();
    assert.equal(String(stored.user), String(owner._id));
    assert.equal(stored.amount, 500);
    assert.equal(stored.currency, 'USD', 'currency is an intentionally editable financial field');
    assert.equal(stored.needsReview, true);
    assert.equal(stored.ingestionSource, 'CSV');
    assert.notEqual(stored.dedupFingerprint, 'attacker-selected');
    assert.equal(stored.idempotencyKeyHash, undefined);

    assert.equal((await send(tokenFor(owner), 'PATCH', '/review')).status, 200);
    assert.equal((await Income.findById(income._id).lean()).needsReview, false);
    assert.equal((await send(tokenFor(owner), 'PATCH', '', { user: String(foreignUser._id), ingestionSource: 'MANUAL' })).status, 400);
  } finally {
    if (server?.listening) await new Promise((resolve) => server.close(resolve));
    const userIds = [owner?._id, foreignUser?._id].filter(Boolean);
    if (userIds.length) {
      await Income.deleteMany({ user: { $in: userIds } });
      await User.deleteMany({ _id: { $in: userIds } });
    }
    if (mongoose.connection.readyState) await mongoose.disconnect();
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';

const mongoUri = process.env.MONGODB_TEST_URI;

test('expense edit and review routes enforce ownership and ignore mass-assigned fields', {
  skip: !mongoUri && 'Set MONGODB_TEST_URI to run Mongo-backed expense mutation tests.',
  timeout: 20_000,
}, async () => {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'expense-mutation-integration-secret';
  const [{ default: express }, { default: mongoose }, { default: jwt }, { default: User }, { default: Expense }, { default: expenseRoutes }] = await Promise.all([
    import('express'), import('mongoose'), import('jsonwebtoken'), import('../src/models/User.js'), import('../src/models/Expense.js'), import('../src/routes/expenseRoutes.js'),
  ]);

  let server;
  let owner;
  let foreignUser;
  let expense;
  try {
    await mongoose.connect(mongoUri, { dbName: 'trac_integration_test', serverSelectionTimeoutMS: 5000 });
    const unique = randomUUID().replaceAll('-', '');
    owner = await User.create({ username: `edit_${unique.slice(0, 20)}`, email: `edit_${unique}@example.test`, password: 'test-only-hash', currency: 'INR' });
    foreignUser = await User.create({ username: `foreign_${unique.slice(0, 18)}`, email: `foreign_${unique}@example.test`, password: 'test-only-hash', currency: 'USD' });
    expense = await Expense.create({
      user: owner._id, title: 'Receipt purchase', amount: 450, currency: 'INR', date: new Date(),
      merchant: 'SWIGGY LTD*ORDER123', normalizedMerchant: 'swiggy', category: 'Food',
      ingestionSource: 'CSV', inputMode: 'CSV Import', needsReview: true,
      dedupFingerprint: `mutation-${unique}`,
    });

    const app = express();
    app.use(express.json());
    app.use('/api/expenses', expenseRoutes);
    server = createServer(app);
    await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
    const baseUrl = `http://127.0.0.1:${server.address().port}/api/expenses`;
    const ownerToken = jwt.sign({ id: String(owner._id) }, process.env.JWT_SECRET, { algorithm: 'HS256', expiresIn: '1m' });
    const foreignToken = jwt.sign({ id: String(foreignUser._id) }, process.env.JWT_SECRET, { algorithm: 'HS256', expiresIn: '1m' });
    const send = (token, method, suffix = '', body) => fetch(`${baseUrl}/${expense.id}${suffix}`, {
      method,
      headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });

    const foreignEdit = await send(foreignToken, 'PUT', '', { amount: 1 });
    assert.equal(foreignEdit.status, 404, 'a foreign owner cannot update the record');
    assert.equal((await send(foreignToken, 'PATCH', '/review')).status, 404, 'a foreign owner cannot acknowledge a review');
    assert.equal((await send(foreignToken, 'DELETE')).status, 404, 'a foreign owner cannot delete the record');

    const massAssignment = await send(ownerToken, 'PUT', '', {
      amount: 500,
      user: String(foreignUser._id),
      currency: 'USD',
      needsReview: false,
      ingestionSource: 'MANUAL',
      inputMode: 'Manual Entry',
      dedupFingerprint: 'attacker-selected-fingerprint',
      idempotencyKeyHash: 'attacker-selected-key',
    });
    assert.equal(massAssignment.status, 200);
    const afterEdit = await Expense.findById(expense._id).select('+dedupFingerprint +idempotencyKeyHash').lean();
    assert.equal(String(afterEdit.user), String(owner._id));
    assert.equal(afterEdit.amount, 500);
    assert.equal(afterEdit.currency, 'INR');
    assert.equal(afterEdit.needsReview, true);
    assert.equal(afterEdit.ingestionSource, 'CSV');
    assert.equal(afterEdit.inputMode, 'CSV Import');
    assert.notEqual(afterEdit.dedupFingerprint, 'attacker-selected-fingerprint');
    assert.equal(afterEdit.idempotencyKeyHash, undefined);

    const reviewed = await send(ownerToken, 'PATCH', '/review');
    assert.equal(reviewed.status, 200);
    assert.equal((await reviewed.json()).reviewed, true);
    assert.equal((await Expense.findById(expense._id).lean()).needsReview, false);
    const unsupportedOnly = await send(ownerToken, 'PUT', '', { user: String(foreignUser._id), currency: 'USD' });
    assert.equal(unsupportedOnly.status, 400, 'a patch with no whitelisted editable fields is rejected');
  } finally {
    if (server?.listening) await new Promise((resolve) => server.close(resolve));
    const userIds = [owner?._id, foreignUser?._id].filter(Boolean);
    if (userIds.length) {
      await Expense.deleteMany({ user: { $in: userIds } });
      await User.deleteMany({ _id: { $in: userIds } });
    }
    if (mongoose.connection.readyState) await mongoose.disconnect();
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  }
});

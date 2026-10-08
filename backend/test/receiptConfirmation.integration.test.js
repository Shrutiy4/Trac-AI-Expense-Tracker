import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';

const mongoUri = process.env.MONGODB_TEST_URI;

test('receipt confirmation is safely retryable and links exactly one owner expense', {
  skip: !mongoUri && 'Set MONGODB_TEST_URI to run Mongo-backed receipt confirmation tests.',
  timeout: 20_000,
}, async () => {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'receipt-confirm-integration-secret';
  const [{ default: express }, { default: mongoose }, { default: jwt }, { default: User }, { default: Expense }, { default: Receipt }, { default: receiptRoutes }] = await Promise.all([
    import('express'), import('mongoose'), import('jsonwebtoken'), import('../src/models/User.js'), import('../src/models/Expense.js'), import('../src/models/Receipt.js'), import('../src/routes/ocrRoutes.js'),
  ]);
  let server;
  let user;
  let receipt;
  try {
    await mongoose.connect(mongoUri, { dbName: 'trac_integration_test', serverSelectionTimeoutMS: 5000 });
    const unique = randomUUID().replaceAll('-', '');
    user = await User.create({ username: `rcpt_${unique.slice(0, 20)}`, email: `rcpt_${unique}@example.test`, password: 'test-only-hash', currency: 'INR' });
    receipt = await Receipt.create({
      user: user._id, originalName: 'review.png', mimeType: 'image/png', filePath: `unused-test-file-${unique}`,
      fileSize: 12, status: 'PROCESSED',
      extracted: { title: 'Swiggy order', amount: 450, date: new Date(), merchant: 'SWIGGY LTD*ORDER123', category: 'Food', currency: 'INR' },
    });
    const app = express();
    app.use(express.json());
    app.use('/api/ocr', receiptRoutes);
    server = createServer(app);
    await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
    const endpoint = `http://127.0.0.1:${server.address().port}/api/ocr/${receipt.id}/confirm`;
    const token = jwt.sign({ id: String(user._id) }, process.env.JWT_SECRET, { algorithm: 'HS256', expiresIn: '1m' });
    const confirm = () => fetch(endpoint, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Swiggy order', amount: 450, date: new Date().toISOString(), merchant: 'UPI-SWIGGY-ORDER123', category: 'Food' }),
    });
    const concurrentResponses = await Promise.all([confirm(), confirm()]);
    const statuses = concurrentResponses.map((response) => response.status);
    assert.ok(statuses.includes(201), `one request creates or links the expense; got ${statuses.join(', ')}`);
    assert.ok(statuses.every((status) => [200, 201, 409].includes(status)), `unexpected confirmation response: ${statuses.join(', ')}`);
    assert.equal(await Expense.countDocuments({ user: user._id }), 1, 'concurrent confirmation must not create two expenses');

    const retry = await confirm();
    assert.equal(retry.status, 200);
    const retryBody = await retry.json();
    assert.equal(retryBody.idempotentReplay, true);
    const linked = await Receipt.findById(receipt._id).lean();
    assert.ok(linked.confirmedExpense);
    assert.equal(String(linked.confirmedExpense), String(retryBody.expense._id));
    const stored = await Expense.findById(linked.confirmedExpense).lean();
    assert.equal(stored.ingestionSource, 'RECEIPT');
    assert.equal(stored.inputMode, 'Image Upload');
  } finally {
    if (server?.listening) await new Promise((resolve) => server.close(resolve));
    if (user) {
      await Promise.all([Receipt.deleteMany({ user: user._id }), Expense.deleteMany({ user: user._id }), User.deleteOne({ _id: user._id })]);
    }
    if (mongoose.connection.readyState) await mongoose.disconnect();
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  }
});

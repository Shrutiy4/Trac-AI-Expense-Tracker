import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const uri = process.env.MONGODB_TEST_URI;
test('monthly notification persistence is repeatable for synthetic spending', {
  skip: !uri && 'Requires disposable loopback MongoDB',
  timeout: 60000,
}, async () => {
  const host = new URL(uri).hostname;
  if (!['localhost', '127.0.0.1', '[::1]'].includes(host)) throw new Error('Disposable loopback MongoDB required');
  const [{ default: mongoose }, { default: User }, { default: Expense }, { default: Notification }, { evaluateSpendingNotifications }] = await Promise.all([
    import('mongoose'), import('../src/models/User.js'), import('../src/models/Expense.js'),
    import('../src/models/SpendingNotification.js'), import('../src/services/spendingNotifications.js'),
  ]);
  let connected = false;
  try {
    await mongoose.connect(uri, { dbName: 'trac_notify_' + randomUUID().replaceAll('-', ''), serverSelectionTimeoutMS: 5000 });
    connected = true;
    await Promise.all([User.init(), Expense.init(), Notification.init()]);
    const user = await User.create({ username: 'synthetic_notify', email: randomUUID() + '@example.test', password: 'test-only', currency: 'INR', timeZone: 'UTC', notificationsEnabled: true, monthlyBudget: 1000, monthlyBudgetCurrency: 'INR' });
    const now = new Date();
    await Expense.insertMany(Array.from({ length: 10 }, (_, i) => ({
      user: user._id, title: 'Synthetic purchase', amount: 100, category: 'Food',
      merchant: 'Example', normalizedMerchant: 'example', currency: 'INR',
      date: now, dedupFingerprint: randomUUID(), source: 'manual',
    })));
    await evaluateSpendingNotifications(user, now);
    await evaluateSpendingNotifications(user, now);
    const rows = await Notification.find({ user: user._id }).lean();
    assert.equal(rows.filter((r) => r.type === 'SMALL_SPEND').length, 1);
    assert.equal(rows.filter((r) => r.type === 'BUDGET').length, 1);
    assert.equal(new Set(rows.map((r) => r.key)).size, rows.length);
  } finally {
    if (connected) {
      try { await mongoose.connection.dropDatabase(); } finally { await mongoose.disconnect(); }
    }
  }
});

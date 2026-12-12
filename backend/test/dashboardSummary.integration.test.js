import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';

const mongoUri = process.env.MONGODB_TEST_URI;

test('dashboard summary aggregates owner and currency facts for the React dashboard', {
  skip: !mongoUri && 'Set MONGODB_TEST_URI to run Mongo-backed dashboard integration tests.',
  timeout: 20_000,
}, async () => {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'dashboard-integration-secret-not-for-production';
  const [{ default: express }, { default: mongoose }, { default: jwt }, { default: User }, { default: Expense }, { default: Income }, { default: Goal }, { default: dashboardRoutes }] = await Promise.all([
    import('express'), import('mongoose'), import('jsonwebtoken'), import('../src/models/User.js'), import('../src/models/Expense.js'), import('../src/models/Income.js'), import('../src/models/Goal.js'), import('../src/routes/dashboardRoutes.js'),
  ]);

  let server;
  let owner;
  let otherUser;
  try {
    await mongoose.connect(mongoUri, { dbName: 'trac_integration_test', serverSelectionTimeoutMS: 5000 });
    const unique = randomUUID().replaceAll('-', '');
    owner = await User.create({ username: `dash_${unique.slice(0, 20)}`, email: `dash_${unique}@example.test`, password: 'test-only-hash', currency: 'INR', weeklyBudget: 180, monthlyBudget: 100 });
    otherUser = await User.create({ username: `other_${unique.slice(0, 20)}`, email: `other_${unique}@example.test`, password: 'test-only-hash', currency: 'INR' });
    const now = new Date();
    const previousMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 5, 12));
    await Expense.create([
      { user: owner._id, title: 'Cafe lunch', amount: 100, currency: 'INR', date: now, category: 'Food', merchant: 'Cafe Mill', normalizedMerchant: 'cafe mill', dedupFingerprint: `dash-${unique}-1` },
      { user: owner._id, title: 'Cafe tea', amount: 50, currency: 'INR', date: now, category: 'Food', merchant: 'Cafe Mill', normalizedMerchant: 'cafe mill', needsReview: true, dedupFingerprint: `dash-${unique}-2` },
      { user: owner._id, title: 'Older rent', amount: 900, currency: 'INR', date: previousMonth, category: 'Rent', merchant: 'Home', normalizedMerchant: 'home', dedupFingerprint: `dash-${unique}-3` },
      { user: owner._id, title: 'Foreign currency', amount: 500, currency: 'USD', date: now, category: 'Other', merchant: 'Foreign', normalizedMerchant: 'foreign', dedupFingerprint: `dash-${unique}-4` },
      { user: otherUser._id, title: 'Another account', amount: 7777, currency: 'INR', date: now, category: 'Shopping', merchant: 'Other account shop', normalizedMerchant: 'other account shop', needsReview: true, dedupFingerprint: `dash-${unique}-5` },
    ]);
    await Income.create([
      { user: owner._id, title: 'Salary', amount: 1000, source: 'Salary', currency: 'INR', date: now, needsReview: true },
      { user: otherUser._id, title: 'Other salary', amount: 9000, source: 'Salary', currency: 'INR', date: now, needsReview: true },
    ]);
    await Goal.create({ user: owner._id, title: 'Emergency fund', targetAmount: 1000, savedAmount: 200, deadline: new Date(now.getTime() + 60 * 86_400_000), currency: 'INR' });

    const app = express();
    app.use('/api/dashboard', dashboardRoutes);
    server = createServer(app);
    await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
    const baseUrl = `http://127.0.0.1:${server.address().port}`;
    const token = jwt.sign({ id: String(owner._id) }, process.env.JWT_SECRET, { algorithm: 'HS256', expiresIn: '1m' });
    const request = (path, withToken = true) => fetch(`${baseUrl}/api/dashboard${path}`, { headers: withToken ? { Authorization: `Bearer ${token}` } : {} });

    assert.equal((await request('/summary', false)).status, 401, 'dashboard summary requires authentication');
    const summaryResponse = await request('/summary');
    assert.equal(summaryResponse.status, 200);
    const summary = await summaryResponse.json();
    assert.equal(summary.currency, 'INR');
    assert.equal(summary.today, 150);
    assert.equal(summary.thisWeek, 150);
    assert.equal(summary.thisMonth, 150);
    assert.equal(summary.todayIncome, 1000);
    assert.equal(summary.thisMonthIncome, 1000);
    assert.equal(summary.netSavings, 850);
    assert.equal(summary.savingsRate, 85);
    assert.equal(summary.budgetStatus.weekly, 'warning');
    assert.equal(summary.budgetStatus.monthly, 'over');
    assert.equal(summary.needsReviewCount, 2, 'review count includes only the authenticated owner expense and income rows');
    assert.deepEqual(summary.topMerchants, [{ key: 'cafe mill', merchant: 'Cafe Mill', total: 150, transactions: 2 }]);
    assert.equal(summary.goalProgress.length, 1);
    assert.equal(summary.goalProgress[0].title, 'Emergency fund');
    assert.equal(summary.goalProgress[0].remainingAmount, 800);
    assert.equal(summary.recent[0].title, 'Cafe tea');

    const categoryResponse = await request('/category-breakdown');
    assert.equal(categoryResponse.status, 200);
    const categories = await categoryResponse.json();
    assert.deepEqual(categories, { total: 150, categories: [{ name: 'Food', value: 150, sharePercent: 100 }] });
  } finally {
    if (server?.listening) await new Promise((resolve) => server.close(resolve));
    const userIds = [owner?._id, otherUser?._id].filter(Boolean);
    if (userIds.length) {
      await Promise.all([
        Expense.deleteMany({ user: { $in: userIds } }),
        Income.deleteMany({ user: { $in: userIds } }),
        Goal.deleteMany({ user: { $in: userIds } }),
        User.deleteMany({ _id: { $in: userIds } }),
      ]);
    }
    if (mongoose.connection.readyState) await mongoose.disconnect();
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { validateExpensePayload } from '../src/utils/expenseValidation.js';

const mongoUri = process.env.MONGODB_TEST_URI;

test('consumption API returns controlled MongoDB totals, isolates owners/currencies, and respects date boundaries', {
  skip: !mongoUri && 'Set MONGODB_TEST_URI to a disposable MongoDB instance to run consumption aggregation integration tests.',
  timeout: 60_000,
}, async () => {
  let testHost;
  try { testHost = new URL(mongoUri).hostname.replace(/^\[|\]$/g, ''); }
  catch { throw new Error('MONGODB_TEST_URI must be a valid URI for a disposable local MongoDB instance.'); }
  if (!['localhost', '127.0.0.1', '::1'].includes(testHost)) {
    throw new Error('Consumption integration tests only run against loopback MongoDB hosts to prevent accidental shared or production database access.');
  }
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'consumption-test-only-secret-do-not-reuse';
  const [{ default: express }, { default: mongoose }, { default: jwt }, { default: User }, { default: Expense }, { default: analyticsRoutes }, { normalizeMerchant }] = await Promise.all([
    import('express'), import('mongoose'), import('jsonwebtoken'), import('../src/models/User.js'), import('../src/models/Expense.js'), import('../src/routes/analyticsRoutes.js'), import('../src/services/merchantNormalizer.js'),
  ]);
  const databaseName = `trac_consumption_${randomUUID().replaceAll('-', '')}`;
  let server;
  let connected = false;

  const makeExpense = (user, day, amount, category, merchant, currency = 'INR', fingerprint = randomUUID()) => {
    const normalized = normalizeMerchant(merchant || '');
    return {
      user,
      title: merchant || 'Unlabeled expense',
      amount,
      category,
      merchant: normalized.canonicalName,
      normalizedMerchant: normalized.normalizedKey,
      currency,
      date: new Date(`${day}T12:00:00.000Z`),
      dedupFingerprint: fingerprint,
    };
  };
  const shiftedMonth = (delta) => {
    const current = new Date();
    const first = new Date(Date.UTC(current.getUTCFullYear(), current.getUTCMonth() + delta, 1));
    return `${first.getUTCFullYear()}-${String(first.getUTCMonth() + 1).padStart(2, '0')}`;
  };
  const monthDay = (month, day) => `${month}-${String(day).padStart(2, '0')}`;

  try {
    await mongoose.connect(mongoUri, { dbName: databaseName, serverSelectionTimeoutMS: 5000 });
    connected = true;
    await Promise.all([User.init(), Expense.init()]);
    const owner = await User.create({ username: `cons_owner_${Date.now()}`, email: `cons-owner-${randomUUID()}@example.test`, password: 'test-only-hash', currency: 'INR' });
    const other = await User.create({ username: `cons_other_${Date.now()}`, email: `cons-other-${randomUUID()}@example.test`, password: 'test-only-hash', currency: 'INR' });
    const recurringOwner = await User.create({ username: `cons_recurring_${Date.now()}`, email: `cons-recurring-${randomUUID()}@example.test`, password: 'test-only-hash', currency: 'INR' });

    const known = [
      makeExpense(owner._id, '2026-01-01', 150, 'Food', 'Zomato'),
      makeExpense(owner._id, '2026-01-02', 250, 'Food', 'UPI-SWIGGY-ORDER123'),
      makeExpense(owner._id, '2026-01-15', 500, 'Groceries', 'DMart'),
      makeExpense(owner._id, '2026-01-31', 200, 'Transport', 'Uber'),
      makeExpense(owner._id, '2026-01-31', 100, 'Food', 'Zomato'),
      makeExpense(owner._id, '2026-01-20', 300, null, ''),
      makeExpense(owner._id, '2025-12-01', 100, 'Food', 'Zomato'),
      makeExpense(owner._id, '2025-12-05', 300, 'Groceries', 'DMart'),
      makeExpense(owner._id, '2025-12-15', 150, 'Transport', 'Uber'),
      makeExpense(owner._id, '2025-12-20', 50, 'Food', ''),
      makeExpense(owner._id, '2026-01-10', 9000, 'Shopping', 'USD Store', 'USD'),
      makeExpense(other._id, '2026-01-10', 10000, 'Shopping', 'Other User'),
    ];

    // Explicitly test midnight and end-of-day boundaries for a non-UTC user timezone.
    known.push(
      { ...makeExpense(owner._id, '2025-12-31', 25, 'Food', 'Boundary Start'), date: new Date('2025-12-31T18:30:00.000Z') },
      { ...makeExpense(owner._id, '2026-02-01', 35, 'Food', 'Boundary End'), date: new Date('2026-02-01T18:29:59.999Z') },
    );

    // Recurrence fixture uses the three most recent completed months relative to test execution.
    const [month3, month2, month1] = [-3, -2, -1].map(shiftedMonth);
    known.push(
      makeExpense(recurringOwner._id, monthDay(month3, 12), 90, 'Subscriptions', 'Netflix'),
      makeExpense(recurringOwner._id, monthDay(month2, 12), 100, 'Subscriptions', 'Netflix'),
      makeExpense(recurringOwner._id, monthDay(month1, 12), 110, 'Subscriptions', 'Netflix'),
      ...[-3, -2, -1].flatMap((offset) => [
        makeExpense(recurringOwner._id, monthDay(shiftedMonth(offset), 4), 50, 'Food', 'Coffee Hub'),
        makeExpense(recurringOwner._id, monthDay(shiftedMonth(offset), 18), 60, 'Food', 'Coffee Hub'),
      ]),
      makeExpense(recurringOwner._id, monthDay(month3, 6), 100, 'Digital', 'Gap Service'),
      makeExpense(recurringOwner._id, monthDay(month1, 6), 100, 'Digital', 'Gap Service'),
      makeExpense(recurringOwner._id, monthDay(month3, 8), 100, 'Other', 'Variable Service'),
      makeExpense(recurringOwner._id, monthDay(month2, 8), 100, 'Other', 'Variable Service'),
      makeExpense(recurringOwner._id, monthDay(month1, 8), 130, 'Other', 'Variable Service'),
    );
    await Expense.insertMany(known);

    const duplicate = { ...known[0], _id: undefined };
    await assert.rejects(Expense.create(duplicate), /duplicate key/i, 'the exact-fingerprint index prevents a stored duplicate');
    assert.match(validateExpensePayload({ title: 'Refund', amount: -10 }).error, /must be positive/i, 'current expense API convention rejects negative/refund amounts');

    const app = express();
    app.use('/api/analytics', analyticsRoutes);
    server = createServer(app);
    await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
    const baseUrl = `http://127.0.0.1:${server.address().port}/api/analytics/consumption`;
    const tokenFor = (user) => jwt.sign({ id: user.id }, process.env.JWT_SECRET, { expiresIn: '5m' });
    const get = (user, params, timeZone = 'UTC') => fetch(`${baseUrl}?${new URLSearchParams(params)}`, { headers: { Authorization: `Bearer ${tokenFor(user)}`, 'X-Timezone': timeZone } });

    const response = await get(owner, { period: 'custom', from: '2026-01-01', to: '2026-01-31', smallSpendThreshold: '200', currency: 'INR' });
    assert.equal(response.status, 200);
    const facts = await response.json();
    assert.deepEqual(facts.totals, {
      amount: 1500, transactionCount: 6, comparisonAmount: 625, comparisonTransactionCount: 5,
      changeAmount: 875, changePercent: 140,
      calculation: 'sum of recorded expenses in the selected currency and period',
    });
    assert.equal(facts.smallSpending.transactionCount, 3, 'the threshold includes amounts exactly equal to 200');
    assert.equal(facts.smallSpending.totalAmount, 450);
    assert.equal(facts.smallSpending.averageAmount, 150);
    assert.equal(facts.smallSpending.comparison.totalAmount, 325);
    assert.equal(facts.frequency.transactionCount, 6);
    assert.equal(facts.frequency.comparisonTransactionCount, 5);
    assert.equal(facts.frequency.changePercent, 20);
    assert.equal(facts.categoryChanges.find((item) => item.category === 'Food').amount, 500);
    assert.equal(facts.categoryChanges.find((item) => item.category === 'Food').comparisonAmount, 175);
    assert.equal(facts.topMerchants.find((item) => item.normalizedMerchant === 'dmart').sharePercent, 33.33);
    assert.equal(facts.coverage.completeness, 'unknown');

    const zoned = await get(owner, { period: 'custom', from: '2026-01-01', to: '2026-01-31', currency: 'INR' }, 'Asia/Kolkata');
    assert.equal(zoned.status, 200);
    const zonedFacts = await zoned.json();
    assert.equal(zonedFacts.totals.amount, 1525, 'local January includes the start boundary and excludes February 2 local');
    assert.equal(zonedFacts.totals.transactionCount, 7);
    assert.equal(zonedFacts.period.timeZone, 'Asia/Kolkata');

    const empty = await get(owner, { period: 'custom', from: '2024-01-01', to: '2024-01-31', currency: 'INR' });
    const emptyFacts = await empty.json();
    assert.equal(empty.status, 200);
    assert.equal(emptyFacts.totals.amount, 0);
    assert.equal(emptyFacts.coverage.analysisEligible, false);
    assert.equal(emptyFacts.coverage.eligibility, 'INSUFFICIENT_RECORDED_HISTORY');

    const ownerScoped = await get(other, { period: 'custom', from: '2026-01-01', to: '2026-01-31', currency: 'INR' });
    const otherFacts = await ownerScoped.json();
    assert.equal(otherFacts.totals.amount, 10000);
    assert.equal(otherFacts.totals.transactionCount, 1);

    const recurrence = await get(recurringOwner, { period: 'last_3_months', currency: 'INR' });
    const recurrenceFacts = await recurrence.json();
    assert.equal(recurrence.status, 200);
    assert.deepEqual(recurrenceFacts.recurringCandidates.items.map((item) => item.merchant), ['Netflix']);
    assert.equal(recurrenceFacts.recurringCandidates.items[0].transactionCount, 3);
    assert.equal(recurrenceFacts.recurringCandidates.items[0].averageMonthlyAmount, 100);
    assert.equal(recurrenceFacts.recurringCandidates.items[0].amountVariationPercent, 20, 'the exact 20% maximum variation is included');
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve));
    if (connected) {
      try { await mongoose.connection.dropDatabase(); } finally { await mongoose.disconnect(); }
    }
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  }
});

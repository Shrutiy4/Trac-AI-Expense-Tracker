import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';

const mongoUri = process.env.MONGODB_TEST_URI;

test('goal lifecycle derives owner and progress server-side and supports idempotent create and completion', {
  skip: !mongoUri && 'Set MONGODB_TEST_URI to run Mongo-backed goal lifecycle tests.',
  timeout: 20_000,
}, async () => {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'goal-lifecycle-integration-secret';
  const [{ default: express }, { default: mongoose }, { default: jwt }, { default: User }, { default: Goal }, { default: goalRoutes }] = await Promise.all([
    import('express'), import('mongoose'), import('jsonwebtoken'), import('../src/models/User.js'), import('../src/models/Goal.js'), import('../src/routes/goalRoutes.js'),
  ]);
  let server;
  let owner;
  let foreignUser;
  let goalId;
  try {
    await mongoose.connect(mongoUri, { dbName: 'trac_integration_test', serverSelectionTimeoutMS: 5000 });
    const unique = randomUUID().replaceAll('-', '');
    owner = await User.create({ username: `goal_${unique.slice(0, 20)}`, email: `goal_${unique}@example.test`, password: 'test-only-hash', currency: 'INR' });
    foreignUser = await User.create({ username: `other_${unique.slice(0, 18)}`, email: `other_${unique}@example.test`, password: 'test-only-hash' });
    const app = express();
    app.use(express.json());
    app.use('/api/goals', goalRoutes);
    server = createServer(app);
    await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
    const baseUrl = `http://127.0.0.1:${server.address().port}/api/goals`;
    const tokenFor = (user) => jwt.sign({ id: String(user._id) }, process.env.JWT_SECRET, { algorithm: 'HS256', expiresIn: '1m' });
    const send = (token, method, suffix = '', body, headers = {}) => fetch(`${baseUrl}${suffix}`, {
      method,
      headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const payload = {
      title: 'Buy Laptop', targetAmount: 80000, savedAmount: 30000,
      deadline: new Date(Date.now() + 8 * 30 * 24 * 60 * 60 * 1000).toISOString(), notes: 'Interview example',
    };
    const idempotencyKey = randomUUID();
    const created = await send(tokenFor(owner), 'POST', '', payload, { 'Idempotency-Key': idempotencyKey });
    assert.equal(created.status, 201);
    const createdBody = await created.json();
    goalId = createdBody.goal._id;
    assert.equal(createdBody.goal.currency, 'INR', 'currency comes from the authenticated account');
    assert.equal(createdBody.goal.remainingAmount, 50000);
    assert.equal(createdBody.goal.progressPercentage, 37.5);
    assert.ok(createdBody.goal.requiredMonthlySaving > 0, 'monthly savings pace is computed by the server');

    const replay = await send(tokenFor(owner), 'POST', '', payload, { 'Idempotency-Key': idempotencyKey });
    assert.equal(replay.status, 200);
    assert.equal((await replay.json()).idempotentReplay, true);
    assert.equal(await Goal.countDocuments({ user: owner._id }), 1);
    const conflict = await send(tokenFor(owner), 'POST', '', { ...payload, title: 'Different goal' }, { 'Idempotency-Key': idempotencyKey });
    assert.equal(conflict.status, 409, 'reusing a key for a different goal payload is rejected');

    const foreignUpdate = await send(tokenFor(foreignUser), 'PATCH', `/${goalId}`, { savedAmount: 40000 });
    assert.equal(foreignUpdate.status, 404);
    const edited = await send(tokenFor(owner), 'PATCH', `/${goalId}`, {
      savedAmount: 40000, status: 'COMPLETE', user: String(foreignUser._id), currency: 'USD', idempotencyKeyHash: 'attacker-selected',
    });
    assert.equal(edited.status, 200);
    const editedBody = await edited.json();
    assert.equal(editedBody.goal.savedAmount, 40000);
    assert.equal(editedBody.goal.remainingAmount, 40000);
    assert.equal(editedBody.goal.status, 'ACTIVE', 'status is derived from saved and target amounts');
    assert.equal(editedBody.goal.currency, 'INR');
    assert.equal(String(editedBody.goal.user), String(owner._id));

    const contributionPayload = { amount: 10000, expectedSavedAmount: 40000 };
    assert.equal((await send(tokenFor(foreignUser), 'POST', `/${goalId}/contributions`, contributionPayload)).status, 404, 'goal contribution is owner-scoped');
    const concurrentContributions = await Promise.all([
      send(tokenFor(owner), 'POST', `/${goalId}/contributions`, contributionPayload),
      send(tokenFor(owner), 'POST', `/${goalId}/contributions`, contributionPayload),
    ]);
    assert.deepEqual(concurrentContributions.map((response) => response.status).sort(), [200, 409], 'compare-and-swap allows only one concurrent contribution using the same saved balance');
    assert.equal(Number((await Goal.findById(goalId)).savedAmount), 50000, 'a repeated request cannot add the same contribution twice');
    assert.equal((await send(tokenFor(owner), 'POST', `/${goalId}/contributions`, { amount: 40000, expectedSavedAmount: 50000 })).status, 400, 'contributions cannot exceed the remaining target');

    const impossibleTarget = await send(tokenFor(owner), 'PATCH', `/${goalId}`, { targetAmount: 35000 });
    assert.equal(impossibleTarget.status, 400, 'target cannot be reduced below saved amount');
    const completed = await send(tokenFor(owner), 'PATCH', `/${goalId}/complete`);
    assert.equal(completed.status, 200);
    const completedBody = await completed.json();
    assert.equal(completedBody.goal.status, 'COMPLETE');
    assert.equal(completedBody.goal.savedAmount, completedBody.goal.targetAmount);
    assert.equal(completedBody.goal.remainingAmount, 0);
  } finally {
    if (server?.listening) await new Promise((resolve) => server.close(resolve));
    const userIds = [owner?._id, foreignUser?._id].filter(Boolean);
    if (userIds.length) {
      await Goal.deleteMany({ user: { $in: userIds } });
      await User.deleteMany({ _id: { $in: userIds } });
    }
    if (goalId) await Goal.deleteOne({ _id: goalId });
    if (mongoose.connection.readyState) await mongoose.disconnect();
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  }
});

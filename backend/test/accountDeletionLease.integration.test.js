import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';

const mongoUri = process.env.MONGODB_TEST_URI;

test('account deletion waits for upload leases and blocks new uploads after tombstoning', {
  skip: !mongoUri && 'Set MONGODB_TEST_URI to run isolated Mongo-backed account-deletion tests.',
  timeout: 30_000,
}, async () => {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'integration-test-only-secret-do-not-reuse';
  const [{ default: express }, { default: mongoose }, { default: jwt }, { default: User }, { default: authMiddleware }, { reserveIngestionLease, renewIngestionLease, releaseIngestionLease }, { default: userSettingsRoutes }] = await Promise.all([
    import('express'), import('mongoose'), import('jsonwebtoken'), import('../src/models/User.js'), import('../src/middleware/authMiddleware.js'), import('../src/middleware/ingestionLease.js'), import('../src/routes/userSettingsRoutes.js'),
  ]);

  let server;
  let user;
  try {
    await mongoose.connect(mongoUri, { dbName: 'trac_delete_lease_test', serverSelectionTimeoutMS: 5000 });
    user = await User.create({ username: `delete_${Date.now()}`, email: `delete_${Date.now()}@example.test`, password: 'test-only-hash' });
    const app = express();
    app.use('/api/user', userSettingsRoutes);
    app.post('/test/ingestion-lease', authMiddleware, reserveIngestionLease, async (req, res) => res.status(await renewIngestionLease(req) ? 202 : 410).end());
    server = createServer(app);
    await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
    const baseUrl = `http://127.0.0.1:${server.address().port}`;
    const token = jwt.sign({ id: String(user._id) }, process.env.JWT_SECRET, { algorithm: 'HS256', expiresIn: '1m' });
    const upload = () => fetch(`${baseUrl}/test/ingestion-lease`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } });
    const removeAccount = () => fetch(`${baseUrl}/api/user/delete`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } });

    assert.equal((await upload()).status, 202, 'active account can reserve an upload lease');
    let leasedUser = await User.findById(user._id).select('+ingestionLeases +deletionRequestedAt');
    assert.equal(leasedUser.ingestionLeases.length, 1);
    await User.updateOne({ _id: user._id }, { $set: { 'ingestionLeases.0.expiresAt': new Date(Date.now() - 1_000) } });
    assert.equal(await renewIngestionLease({ ingestionLease: { userId: user._id, token: leasedUser.ingestionLeases[0].token } }), false, 'expired lease cannot authorize a delayed write');
    assert.equal((await upload()).status, 202, 'new upload prunes an expired lease and reserves a fresh one');
    leasedUser = await User.findById(user._id).select('+ingestionLeases +deletionRequestedAt');
    assert.equal(leasedUser.ingestionLeases.length, 1);

    const firstDelete = await removeAccount();
    assert.equal(firstDelete.status, 409, 'deletion waits while a request may still create an upload record');
    const tombstone = await User.findById(user._id).select('+deletionRequestedAt +ingestionLeases');
    assert.ok(tombstone.deletionRequestedAt, 'deletion request tombstones account before waiting');
    assert.equal((await upload()).status, 410, 'tombstoned account cannot begin another upload');
    assert.equal(await renewIngestionLease({ ingestionLease: { userId: user._id, token: leasedUser.ingestionLeases[0].token } }), false, 'tombstone fences a delayed request before it creates a record');

    await releaseIngestionLease({ ingestionLease: { userId: user._id, token: leasedUser.ingestionLeases[0].token } });
    assert.equal((await removeAccount()).status, 200, 'deletion completes after the active upload releases its lease');
    assert.equal(await User.exists({ _id: user._id }), null, 'user record is removed only after lease drain');
  } finally {
    if (server?.listening) await new Promise((resolve) => server.close(resolve));
    if (user?._id) await User.deleteOne({ _id: user._id });
    if (mongoose.connection.readyState) await mongoose.disconnect();
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';

const mongoUri = process.env.MONGODB_TEST_URI;

test('refresh route rotates cookies and revokes a family when its consumed token is replayed', {
  skip: !mongoUri && 'Set MONGODB_TEST_URI to run isolated Mongo-backed session tests.',
  timeout: 30_000,
}, async () => {
  const previousSecret = process.env.JWT_SECRET;
  const previousOrigins = process.env.CORS_ORIGINS;
  process.env.JWT_SECRET = 'integration-test-only-secret-do-not-reuse';
  process.env.CORS_ORIGINS = 'http://localhost:5173';
  const [{ default: express }, { default: mongoose }, { default: User }, { default: RefreshSession }, { default: authRoutes }] = await Promise.all([
    import('express'), import('mongoose'), import('../src/models/User.js'), import('../src/models/RefreshSession.js'), import('../src/routes/authRoutes.js'),
  ]);

  let server;
  let user;
  try {
    await mongoose.connect(mongoUri, { dbName: 'trac_integration_test', serverSelectionTimeoutMS: 5000 });
    user = await User.create({
      username: `refresh_${Date.now()}`,
      email: `refresh_${Date.now()}@example.test`,
      password: 'test-only-hash',
    });

    const app = express();
    app.use(express.json());
    app.use('/api/auth', authRoutes);
    server = createServer(app);
    await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
    const baseUrl = `http://127.0.0.1:${server.address().port}`;
    const sendRefresh = (token) => fetch(`${baseUrl}/api/auth/refresh`, {
      method: 'POST',
      headers: {
        Origin: 'http://localhost:5173',
        ...(token ? { Cookie: `trac_refresh=${encodeURIComponent(token)}` } : {}),
      },
    });
    const refreshTokenFrom = (response) => {
      const cookie = response.headers.get('set-cookie');
      const match = cookie?.match(/trac_refresh=([^;]*)/);
      return match ? decodeURIComponent(match[1]) : null;
    };

    const { default: bcrypt } = await import('bcryptjs');
    user.password = await bcrypt.hash('integration-password-123', 4);
    await user.save();
    const authenticated = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { Origin: 'http://localhost:5173', 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: user.username, password: 'integration-password-123' }),
    });
    assert.equal(authenticated.status, 200, 'valid credentials create a session');
    const oldToken = refreshTokenFrom(authenticated);
    assert.ok(oldToken, 'login returns an HttpOnly refresh cookie');
    assert.match(authenticated.headers.get('set-cookie'), /HttpOnly/);

    const rotated = await sendRefresh(oldToken);
    assert.equal(rotated.status, 200, 'valid refresh token rotates successfully');
    const newToken = refreshTokenFrom(rotated);
    assert.ok(newToken && newToken !== oldToken, 'rotation returns a new refresh token');
    assert.ok((await rotated.json()).token, 'rotation issues a new access token');

    const replay = await sendRefresh(oldToken);
    assert.equal(replay.status, 401, 'consumed token cannot be used again');
    const persisted = await RefreshSession.findOne({ user: user._id });
    assert.ok(persisted.revokedAt, 'replay revokes the active token family');
    assert.equal((await sendRefresh(newToken)).status, 401, 'the rotated token is unusable after family revocation');
  } finally {
    if (server?.listening) await new Promise((resolve) => server.close(resolve));
    if (user?._id) {
      await Promise.all([
        RefreshSession.deleteMany({ user: user._id }),
        User.deleteOne({ _id: user._id }),
      ]);
    }
    if (mongoose.connection.readyState) await mongoose.disconnect();
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
    if (previousOrigins === undefined) delete process.env.CORS_ORIGINS;
    else process.env.CORS_ORIGINS = previousOrigins;
  }
});

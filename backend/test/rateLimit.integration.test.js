import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';

const mongoUri = process.env.MONGODB_TEST_URI;

test('Mongo-backed limits are enforced across independent Express instances', {
  skip: !mongoUri && 'Set MONGODB_TEST_URI to run shared Mongo rate-limit integration tests.',
  timeout: 20_000,
}, async () => {
  const [{ default: express }, { default: mongoose }, { default: RateLimitBucket }, { rateLimit }] = await Promise.all([
    import('express'), import('mongoose'), import('../src/models/RateLimitBucket.js'), import('../src/middleware/rateLimit.js'),
  ]);
  const appServers = [];
  const testIdentity = `rate-limit-integration-${randomUUID()}`;
  const windowMs = 60_000;
  const fixedNow = Date.now();
  const windowStart = Math.floor(fixedNow / windowMs) * windowMs;
  const bucketId = createHash('sha256').update(`/api/limited|${windowMs}|${testIdentity}|${windowStart}`).digest('hex');
  try {
    await mongoose.connect(mongoUri, { dbName: 'trac_integration_test', serverSelectionTimeoutMS: 5000 });
    await RateLimitBucket.createIndexes();
    const createServer = () => {
      const app = express();
      const router = express.Router();
      router.post('/limited', (req, _res, next) => { req.user = { id: testIdentity }; next(); }, rateLimit({ windowMs, max: 3, key: (req) => req.user.id, now: () => fixedNow }), (_req, res) => res.sendStatus(204));
      app.use('/api', router);
      const server = app.listen(0, '127.0.0.1');
      appServers.push(server);
      return new Promise((resolve, reject) => {
        server.once('listening', () => resolve(`http://127.0.0.1:${server.address().port}`));
        server.once('error', reject);
      });
    };
    const [instanceA, instanceB] = await Promise.all([createServer(), createServer()]);
    const statuses = [];
    for (const [index, baseUrl] of [instanceA, instanceB, instanceA, instanceB].entries()) {
      statuses.push((await fetch(`${baseUrl}/api/limited`, { method: 'POST' })).status);
      if (index === 2) assert.deepEqual(statuses, [204, 204, 204]);
    }
    assert.equal(statuses[3], 429, 'the fourth request across two independent servers exceeds the shared limit');
  } finally {
    await Promise.all(appServers.map((server) => new Promise((resolve) => server.close(resolve))));
    if (mongoose.connection.readyState !== 0) {
      await RateLimitBucket.deleteOne({ _id: bucketId });
      await mongoose.disconnect();
    }
  }
});

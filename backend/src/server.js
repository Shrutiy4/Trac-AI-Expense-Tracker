import express from 'express';
import dotenv from 'dotenv';
import cors from 'cors';
import expenseRoutes from './routes/expenseRoutes.js';
import connectDB from './config/db.js';
import authRoutes from './routes/authRoutes.js'
import userSettingsRoutes from './routes/userSettingsRoutes.js';
import dashboardRoutes from './routes/dashboardRoutes.js';
import ocrRoutes from './routes/ocrRoutes.js';
import metaRoutes from './routes/metaRoutes.js';
import analyticsRoutes from './routes/analyticsRoutes.js';
import aiRoutes from './routes/aiRoutes.js';
import incomeRoutes from './routes/incomeRoutes.js';
import goalRoutes from './routes/goalRoutes.js';
import csvRoutes from './routes/csvRoutes.js';

import path from "path";
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import errorHandler from './middleware/errorHandler.js';
import { startReceiptWorker } from './workers/receiptWorker.js';
import { startCsvImportWorker } from './workers/csvImportWorker.js';
import { startSpendingNotificationWorker } from './workers/spendingNotificationWorker.js';
import spendingNotificationRoutes from './routes/spendingNotificationRoutes.js';
import { getAllowedOrigins, isAllowedOrigin } from './config/allowedOrigins.js';
import { logSafeError } from './utils/safeLogger.js';
import { createMongoCommandMetrics } from './utils/mongoCommandMetrics.js';
import { openApiSpec } from './docs/openapi.js';
import { closeOwnerStatusStreams } from './services/ownerStatusStream.js';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5001;
if (process.env.NODE_ENV === 'production' && (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32)) throw new Error('JWT_SECRET must contain at least 32 characters in production.');
if (process.env.NODE_ENV === 'production' && (!process.env.IDEMPOTENCY_SECRET || process.env.IDEMPOTENCY_SECRET.length < 32)) throw new Error('IDEMPOTENCY_SECRET must contain at least 32 characters in production.');
const trustedProxyHops = process.env.TRUST_PROXY_HOPS === undefined ? 0 : Number(process.env.TRUST_PROXY_HOPS);
if (!Number.isInteger(trustedProxyHops) || trustedProxyHops < 0 || trustedProxyHops > 5) throw new Error('TRUST_PROXY_HOPS must be an integer between 0 and 5.');
app.set('trust proxy', trustedProxyHops);
const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');


const allowedOrigins = getAllowedOrigins();
app.use(cors({ origin(origin, callback) { if (!origin || isAllowedOrigin(origin, allowedOrigins)) return callback(null, true); return callback(new Error('Origin is not allowed by CORS.')); }, credentials: true }));

app.disable('x-powered-by');
app.use((req, res, next) => {
  const startedAt = process.hrtime.bigint();
  req.requestId = randomUUID();
  res.setHeader('X-Request-ID', req.requestId);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  if (process.env.NODE_ENV === 'production') {
    res.setHeader('Content-Security-Policy', "default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; img-src 'self' data: blob:; font-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; upgrade-insecure-requests");
    res.setHeader('Strict-Transport-Security', 'max-age=15552000');
  }
  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - startedAt) / 1_000_000;
    console.log(JSON.stringify({ level: res.statusCode >= 500 ? 'error' : 'info', event: 'http_request', requestId: req.requestId, method: req.method, route: `${req.baseUrl}${req.route?.path || ''}`, status: res.statusCode, durationMs: Math.round(durationMs * 100) / 100 }));
  });
  next();
});
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: false, limit: '1mb' }));

// app.get('/', (req, res) => {
//     res.send('API is running...');
// });

app.use('/api/expenses', expenseRoutes);
app.use('/api/income', incomeRoutes);
app.use('/api/goals', goalRoutes);
app.use('/api/imports/csv', csvRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/user', userSettingsRoutes);
app.use('/api/dashboard', dashboardRoutes);

app.use('/api/ocr', ocrRoutes);

app.use('/api/meta', metaRoutes);

app.use('/api/analytics', analyticsRoutes);
app.use('/api/ai', aiRoutes);
app.use('/api/notifications', spendingNotificationRoutes);
app.get('/api/docs', (_req, res) => res.json(openApiSpec));
app.get('/api/docs/openapi.json', (_req, res) => res.json(openApiSpec));

app.get('/health/live', (_req, res) => res.json({ status: 'alive' }));
app.get('/health/ready', (_req, res) => {
  const mongodb = mongoose.connection.readyState === 1 ? 'ready' : 'unavailable';
  const workers = { ...workerStatus };
  const ready = !shuttingDown && mongodb === 'ready' && Object.values(workers).every((status) => status === 'running');
  res.status(ready ? 200 : 503).json({
    status: ready ? 'ready' : 'not_ready',
    dependencies: { mongodb, workers },
  });
});

app.use('/api', (_req, res) => res.status(404).json({ message: 'API endpoint not found.' }));



if(process.env.NODE_ENV === "production"){
    app.use(express.static(path.join(projectRoot, "frontend/dist")));

    app.get("*", (req, res) => {
    res.sendFile(path.join(projectRoot, "frontend/dist", "index.html"));
    });
}

app.use(errorHandler);


let httpServer;
let workerController;
let workerTasks = [];
const workerStatus = { receipt: 'starting', csvImport: 'starting', spendingNotifications: 'starting' };
let mongoCommandMetrics;
let shutdownPromise;
let shuttingDown = false;

async function shutdown(signal) {
  if (shutdownPromise) return shutdownPromise;
  shuttingDown = true;
  shutdownPromise = (async () => {
    console.log(JSON.stringify({ level: 'info', event: 'shutdown_started', signal }));
    const deadline = setTimeout(() => {
      console.error(JSON.stringify({ level: 'error', event: 'shutdown_deadline_exceeded', timeoutMs: 30_000 }));
      process.exit(1);
    }, 30_000);

    try {
      // Close long-lived SSE responses before waiting for the HTTP server to
      // drain, otherwise an open import/receipt stream can block shutdown.
      closeOwnerStatusStreams();
      const httpClose = httpServer?.listening
        ? new Promise((resolve, reject) => httpServer.close((error) => error ? reject(error) : resolve()))
        : Promise.resolve();
      workerController?.abort();
      await Promise.allSettled(workerTasks);
      await httpClose;
      mongoCommandMetrics?.stop();
      await mongoose.disconnect();
      clearTimeout(deadline);
      console.log(JSON.stringify({ level: 'info', event: 'shutdown_complete' }));
    } catch (error) {
      clearTimeout(deadline);
      console.error(JSON.stringify({ level: 'error', event: 'shutdown_failed', errorType: error.name }));
      process.exitCode = 1;
    }
  })();
  return shutdownPromise;
}

process.once('SIGTERM', () => { shutdown('SIGTERM'); });
process.once('SIGINT', () => { shutdown('SIGINT'); });

connectDB().then(() => {
    if (shuttingDown) return mongoose.disconnect();
    mongoCommandMetrics = createMongoCommandMetrics(mongoose.connection.getClient());
    httpServer = app.listen(PORT, () => {
        console.log(`Server started on PORT: ${PORT}`);
    });
    workerController = new AbortController();
    const runWorker = (name, start) => {
      workerStatus[name] = 'running';
      return Promise.resolve().then(() => start({ signal: workerController.signal })).then(() => {
        workerStatus[name] = 'stopped';
        if (!workerController.signal.aborted) console.error(JSON.stringify({ level: 'error', event: `${name}_worker_stopped` }));
      }).catch((error) => {
        workerStatus[name] = workerController.signal.aborted ? 'stopped' : 'failed';
        if (!workerController.signal.aborted) logSafeError(`${name}_worker_stopped`, error);
      });
    };
    workerTasks = [
      runWorker('receipt', startReceiptWorker),
      runWorker('csvImport', startCsvImportWorker),
      runWorker('spendingNotifications', startSpendingNotificationWorker),
    ];
}).catch((error) => {
    logSafeError('api_startup_failed', error);
    process.exitCode = 1;
});

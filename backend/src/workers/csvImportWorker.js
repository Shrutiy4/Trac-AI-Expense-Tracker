import { setTimeout as delay } from 'node:timers/promises';
import { unlink } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import CsvImport from '../models/CsvImport.js';
import { importCsv } from '../services/csvImportService.js';
import { csvImportFailureMessage } from '../utils/csvImportErrors.js';
import { csvRetryDelayMs, isRetryableCsvError } from '../services/csvRetry.js';

const STALE_LOCK_MS = 10 * 60 * 1000;
const HEARTBEAT_MS = 30 * 1000;
const MAX_ATTEMPTS = 3;

class LeaseLostError extends Error {}

async function claimJob() {
  const now = new Date();
  const lockToken = randomUUID();
  return CsvImport.findOneAndUpdate({ $or: [
    { status: 'QUEUED', $or: [{ nextAttemptAt: { $lte: now } }, { nextAttemptAt: null }, { nextAttemptAt: { $exists: false } }] },
    { status: 'PROCESSING', processingStartedAt: { $lt: new Date(now.getTime() - STALE_LOCK_MS) } },
  ] }, { $set: { status: 'PROCESSING', processingStartedAt: now, lockToken, lastError: '' }, $inc: { attempts: 1 } }, { returnDocument: 'after', sort: { createdAt: 1 } }).select('+filePath +mapping +lockToken');
}

async function processJob(job, runImport) {
  const startedAt = performance.now();
  let leaseLost = false;
  let heartbeatRunning = false;
  let heartbeatInFlight = Promise.resolve();
  const heartbeat = setInterval(() => {
    if (heartbeatRunning) return;
    heartbeatRunning = true;
    heartbeatInFlight = CsvImport.updateOne({ _id: job._id, status: 'PROCESSING', lockToken: job.lockToken }, { $set: { processingStartedAt: new Date() } })
      .then((result) => { if (result.modifiedCount !== 1) leaseLost = true; })
      .catch(() => { leaseLost = true; })
      .finally(() => { heartbeatRunning = false; });
  }, HEARTBEAT_MS);
  heartbeat.unref?.();
  const assertOwnership = async () => {
    if (leaseLost) throw new LeaseLostError('CSV import lease was lost.');
    const owned = await CsvImport.exists({ _id: job._id, status: 'PROCESSING', lockToken: job.lockToken });
    if (!owned) { leaseLost = true; throw new LeaseLostError('CSV import lease was lost.'); }
  };
  try {
    const progressResult = async (result) => {
      const progress = await CsvImport.updateOne({ _id: job._id, status: 'PROCESSING', lockToken: job.lockToken }, { $set: { result } });
      if (progress.matchedCount !== 1) throw new LeaseLostError('CSV import lease was lost while saving progress.');
    };
    const result = await runImport(job.filePath, String(job.user), job.mapping, job.currency, { importId: String(job._id), timeZone: job.timeZone || 'UTC', assertOwnership, onProgress: progressResult });
    await heartbeatInFlight;
    const completed = await CsvImport.updateOne({ _id: job._id, status: 'PROCESSING', lockToken: job.lockToken }, { $set: { status: 'COMPLETED', result, processingStartedAt: null, lockToken: null, lastError: '' } });
    if (completed.modifiedCount !== 1) throw new LeaseLostError('CSV import lease was lost before completion.');
    await unlink(job.filePath).catch(() => {});
    console.log(JSON.stringify({ level: 'info', event: 'csv_import_complete', importId: String(job._id), attempts: job.attempts, created: result.created, failed: result.failed, durationMs: Math.round(performance.now() - startedAt) }));
  } catch (error) {
    await heartbeatInFlight;
    if (error instanceof LeaseLostError) {
      console.warn(JSON.stringify({ level: 'warn', event: 'csv_import_lease_lost', importId: String(job._id), attempts: job.attempts }));
      return;
    }
    const retry = isRetryableCsvError(error) && job.attempts < MAX_ATTEMPTS;
    const message = csvImportFailureMessage(error, retry);
    const nextAttemptAt = retry ? new Date(Date.now() + csvRetryDelayMs(job.attempts)) : null;
    const failed = await CsvImport.updateOne({ _id: job._id, status: 'PROCESSING', lockToken: job.lockToken }, { $set: {
      status: retry ? 'QUEUED' : 'FAILED',
      nextAttemptAt: nextAttemptAt || new Date(),
      processingStartedAt: null,
      lockToken: null,
      lastError: message,
    } });
    if (failed.modifiedCount === 1 && !retry) await unlink(job.filePath).catch(() => {});
    console.error(JSON.stringify({ level: 'error', event: retry ? 'csv_import_retry_scheduled' : 'csv_import_failed', importId: String(job._id), attempts: job.attempts, retryScheduled: retry, errorType: error.name, durationMs: Math.round(performance.now() - startedAt) }));
  } finally {
    clearInterval(heartbeat);
  }
}

export async function startCsvImportWorker({ signal, runImport = importCsv } = {}) {
  let stopping = false;
  let lastMetric = 0;
  signal?.addEventListener('abort', () => { stopping = true; }, { once: true });
  while (!stopping) {
    try {
      if (Date.now() - lastMetric > 60_000) {
        lastMetric = Date.now();
        const pending = await CsvImport.countDocuments({ status: { $in: ['QUEUED', 'PROCESSING'] } });
        console.log(JSON.stringify({ level: 'info', event: 'csv_import_queue_depth', pending }));
      }
      const job = await claimJob();
      if (job) await processJob(job, runImport);
      else await delay(1000, undefined, { signal }).catch(() => {});
    } catch (error) {
      if (stopping) break;
      console.error(JSON.stringify({ level: 'error', event: 'csv_import_worker_poll_failed', errorType: error.name }));
      await delay(2000, undefined, { signal }).catch(() => {});
    }
  }
}

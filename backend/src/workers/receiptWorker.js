import { setTimeout as delay } from 'node:timers/promises';
import { stat } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import Receipt from '../models/Receipt.js';
import User from '../models/User.js';
import { normalizeMerchant } from '../services/merchantNormalizer.js';
import { normalizeReceiptPrediction, requestMindeePrediction, OcrProviderError } from '../services/receiptOcr.js';
import { receiptLeaseSelector, staleReceiptSelector } from './receiptLease.js';
import { logSafeError } from '../utils/safeLogger.js';

const MAX_ATTEMPTS = 3;
const STALE_LOCK_MS = 60_000;
const HEARTBEAT_MS = 20_000;

class ReceiptLeaseLostError extends Error {}

async function claimReceipt() {
  const now = new Date();
  const processingToken = randomUUID();
  return Receipt.findOneAndUpdate({
    $or: [
      { status: 'UPLOADED', nextAttemptAt: { $lte: now } },
      staleReceiptSelector(now, STALE_LOCK_MS),
    ],
  }, { $set: { status: 'PROCESSING', processingStartedAt: now, processingToken, lastError: '' }, $inc: { attempts: 1 } }, { returnDocument: 'after', sort: { createdAt: 1 } }).select('+filePath +processingToken');
}

async function processReceipt(receipt, requestPrediction) {
  const startedAt = performance.now();
  let leaseLost = false;
  let heartbeatRunning = false;
  let heartbeatInFlight = Promise.resolve();
  const heartbeat = setInterval(() => {
    if (heartbeatRunning) return;
    heartbeatRunning = true;
    heartbeatInFlight = Receipt.updateOne(
      receiptLeaseSelector(receipt._id, receipt.processingToken),
      { $set: { processingStartedAt: new Date() } },
    ).then((result) => { if (result.modifiedCount !== 1) leaseLost = true; }).catch(() => { leaseLost = true; }).finally(() => { heartbeatRunning = false; });
  }, HEARTBEAT_MS);
  heartbeat.unref?.();
  const assertOwnership = async () => {
    if (leaseLost) throw new ReceiptLeaseLostError('Receipt processing lease was lost.');
    let owned;
    try { owned = await Receipt.exists(receiptLeaseSelector(receipt._id, receipt.processingToken)); }
    catch { leaseLost = true; throw new ReceiptLeaseLostError('Receipt processing lease could not be verified.'); }
    if (!owned) { leaseLost = true; throw new ReceiptLeaseLostError('Receipt processing lease was lost.'); }
  };
  try {
    await assertOwnership();
    await stat(receipt.filePath);
    const user = await User.findById(receipt.user).select('currency').lean();
    if (!user) throw new OcrProviderError('Receipt owner no longer exists.');
    await assertOwnership();
    const prediction = await requestPrediction(receipt.filePath);
    const extracted = normalizeReceiptPrediction(prediction, user.currency || 'INR');
    const normalizedMerchant = normalizeMerchant(extracted.merchant);
    if (normalizedMerchant.canonicalName) extracted.merchant = normalizedMerchant.canonicalName;
    await heartbeatInFlight;
    await assertOwnership();
    const completed = await Receipt.updateOne(receiptLeaseSelector(receipt._id, receipt.processingToken), { $set: { status: 'PROCESSED', extracted, lastError: '', processingStartedAt: null, processingToken: null } });
    if (completed.modifiedCount !== 1) throw new ReceiptLeaseLostError('Receipt processing lease was lost before completion.');
    console.log(JSON.stringify({ level: 'info', event: 'receipt_ocr_complete', receiptId: String(receipt._id), attempts: receipt.attempts, durationMs: Math.round(performance.now() - startedAt) }));
  } catch (error) {
    await heartbeatInFlight;
    if (error instanceof ReceiptLeaseLostError) {
      console.warn(JSON.stringify({ level: 'warn', event: 'receipt_ocr_lease_lost', receiptId: String(receipt._id), attempts: receipt.attempts }));
      return;
    }
    const retryable = error instanceof OcrProviderError && error.retryable;
    const retry = retryable && receipt.attempts < MAX_ATTEMPTS;
    const backoffMs = Math.min(60_000, 2_000 * (2 ** Math.max(0, receipt.attempts - 1)));
    const failed = await Receipt.updateOne(receiptLeaseSelector(receipt._id, receipt.processingToken), { $set: {
      status: retry ? 'UPLOADED' : 'FAILED',
      nextAttemptAt: new Date(Date.now() + backoffMs),
      processingStartedAt: null,
      processingToken: null,
      lastError: retry ? 'OCR provider temporarily unavailable; retry scheduled.' : error instanceof OcrProviderError ? error.message.slice(0, 300) : 'Receipt file could not be processed.',
    } });
    if (failed.modifiedCount !== 1) {
      console.warn(JSON.stringify({ level: 'warn', event: 'receipt_ocr_lease_lost', receiptId: String(receipt._id), attempts: receipt.attempts }));
      return;
    }
    console.error(JSON.stringify({ level: 'error', event: 'receipt_ocr_failed', receiptId: String(receipt._id), attempts: receipt.attempts, retryScheduled: retry, errorType: error.name, durationMs: Math.round(performance.now() - startedAt) }));
  } finally {
    clearInterval(heartbeat);
  }
}

export async function startReceiptWorker({ signal, requestPrediction = requestMindeePrediction } = {}) {
  let stopping = false;
  let lastQueueMetric = 0;
  signal?.addEventListener('abort', () => { stopping = true; }, { once: true });
  while (!stopping) {
    try {
      if (Date.now() - lastQueueMetric >= 60_000) {
        lastQueueMetric = Date.now();
        const pending = await Receipt.countDocuments({ status: { $in: ['UPLOADED', 'PROCESSING'] } });
        console.log(JSON.stringify({ level: 'info', event: 'receipt_queue_depth', pending }));
      }
      const receipt = await claimReceipt();
      if (receipt) await processReceipt(receipt, requestPrediction);
      else await delay(1000, undefined, { signal }).catch(() => {});
    } catch (error) {
      if (stopping) break;
      logSafeError('receipt_worker_poll_failed', error);
      await delay(2000, undefined, { signal }).catch(() => {});
    }
  }
}

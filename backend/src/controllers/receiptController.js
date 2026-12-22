import { mkdir, open, unlink } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import multer from 'multer';
import Receipt from '../models/Receipt.js';
import Expense from '../models/Expense.js';
import User from '../models/User.js';
import { canonicalCategoryName } from '../services/categoryService.js';
import { hashIdempotencyKey, hashRequestBody } from '../utils/idempotency.js';
import { validateExpensePayload } from '../utils/expenseValidation.js';
import { normalizeFinancialRecord } from '../services/financialIngestion.js';
import { supportedCurrencyOrFallback } from '../utils/currencies.js';
import { hasLikelyTransactionMatch } from '../services/duplicateDetection.js';
import { logSafeError } from '../utils/safeLogger.js';
import { hasSupportedImageSignature } from '../utils/imageSignature.js';
import { releaseIngestionLease, renewIngestionLease } from '../middleware/ingestionLease.js';
import { createOwnerStatusStream } from '../services/ownerStatusStream.js';

export const streamReceiptStatus = createOwnerStatusStream({
  isValidId: mongoose.isValidObjectId,
  terminalStatuses: ['PROCESSED', 'FAILED', 'DELETE_FAILED'],
  loadStatus: async (id, userId) => {
    const receipt = await Receipt.findOne({ _id: id, user: userId }).lean();
    return receipt && publicReceipt(receipt);
  },
});

const controllerDirectory = path.dirname(fileURLToPath(import.meta.url));
const receiptDirectory = path.resolve(process.env.RECEIPT_STORAGE_PATH || path.join(controllerDirectory, '../../uploads/receipts'));
await mkdir(receiptDirectory, { recursive: true });
const fileTypes = new Map([['image/jpeg', '.jpg'], ['image/png', '.png'], ['image/webp', '.webp']]);
const upload = multer({
  storage: multer.diskStorage({ destination: receiptDirectory, filename: (_req, file, callback) => callback(null, `${randomUUID()}${fileTypes.get(file.mimetype) || '.upload'}`) }),
  // busboy emits partsLimit when the configured count is reached, so allow one
  // sentinel part while files/fields enforce the real one-file, zero-field cap.
  limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 0, fieldNameSize: 80, parts: 2 },
  fileFilter: (_req, file, callback) => callback(null, fileTypes.has(file.mimetype)),
});

const publicReceipt = (receipt) => ({
  id: String(receipt._id), status: receipt.status, attempts: receipt.attempts,
  lastError: receipt.lastError || '', extracted: receipt.extracted || null,
  deletionError: receipt.deletionError || '',
  confirmedExpense: receipt.confirmedExpense || null, createdAt: receipt.createdAt,
});
const publicExpense = (expense) => {
  if (!expense) return null;
  const value = expense.toObject ? expense.toObject() : { ...expense };
  delete value.idempotencyKeyHash; delete value.requestHash; delete value.dedupFingerprint;
  return value;
};

export function receiveReceipt(req, res, next) {
  upload.single('document')(req, res, async (error) => {
    if (!error) return next();
    await releaseIngestionLease(req);
    const tooLarge = error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE';
    res.status(tooLarge ? 413 : 400).json({ message: tooLarge ? 'Receipt must be 5 MB or smaller.' : 'Upload one JPEG, PNG, or WebP image.' });
  });
}

export async function createReceipt(req, res) {
  const file = req.file;
  if (!file) {
    await releaseIngestionLease(req);
    return res.status(400).json({ message: 'Choose a receipt image.' });
  }
  try {
    const activeOwner = await User.exists({ _id: req.user.id, deletionRequestedAt: null });
    if (!activeOwner) {
      await unlink(file.path).catch(() => {});
      return res.status(410).json({ message: 'This account is being deleted.' });
    }
    const image = await open(file.path, 'r');
    const header = Buffer.alloc(12);
    let bytesRead;
    try { ({ bytesRead } = await image.read(header, 0, 12, 0)); } finally { await image.close(); }
    if (!hasSupportedImageSignature(file.mimetype, header.subarray(0, bytesRead))) {
      await unlink(file.path);
      return res.status(400).json({ message: 'File contents do not match a supported receipt image.' });
    }
    if (!await renewIngestionLease(req)) {
      await unlink(file.path).catch(() => {});
      return res.status(410).json({ message: 'This account is being deleted.' });
    }
    const receipt = await Receipt.create({
      user: req.user.id,
      originalName: path.basename(file.originalname.replaceAll('\\', '/')).slice(0, 180),
      mimeType: file.mimetype,
      filePath: file.path,
      fileSize: file.size,
      status: 'UPLOADED',
    });
    res.status(202).json({ receipt: publicReceipt(receipt), message: 'Receipt saved. OCR processing has started.' });
  } catch (error) {
    try { await unlink(file.path); } catch { /* best-effort cleanup for rejected uploads */ }
    logSafeError('receipt_upload_failed', error, req.requestId);
    res.status(500).json({ message: 'Receipt could not be saved for processing.' });
  } finally {
    await releaseIngestionLease(req);
  }
}

export async function getReceipt(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: 'Receipt not found.' });
  try {
    const receipt = await Receipt.findOne({ _id: req.params.id, user: req.user.id }).lean();
    if (!receipt) return res.status(404).json({ message: 'Receipt not found.' });
    res.json({ receipt: publicReceipt(receipt) });
  } catch (error) {
    logSafeError('receipt_read_failed', error, req.requestId);
    res.status(500).json({ message: 'Receipt status could not be fetched.' });
  }
}

export async function deleteReceipt(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: 'Receipt not found.' });
  try {
    const receipt = await Receipt.findOneAndUpdate(
      { _id: req.params.id, user: req.user.id, status: { $in: ['UPLOADED', 'PROCESSED', 'FAILED', 'DELETING', 'DELETE_FAILED'] }, confirmationLock: null },
      { $set: { status: 'DELETING', deletionError: '' } },
      { returnDocument: 'after' },
    ).select('+filePath');
    if (!receipt) {
      const owned = await Receipt.exists({ _id: req.params.id, user: req.user.id });
      return owned
        ? res.status(409).json({ message: 'Receipt processing or confirmation is active. Retry deletion when it finishes.' })
        : res.status(404).json({ message: 'Receipt not found.' });
    }
    try { await unlink(receipt.filePath); }
    catch (error) {
      if (error.code !== 'ENOENT') {
        console.error(JSON.stringify({ level: 'error', event: 'receipt_file_delete_failed', requestId: req.requestId, receiptId: String(receipt._id), errorType: error.name }));
        try {
          await Receipt.updateOne(
            { _id: receipt._id, user: req.user.id, status: 'DELETING' },
            { $set: { status: 'DELETE_FAILED', deletionError: 'Receipt file could not be removed. Retry deletion later.' } },
          );
        } catch (stateError) {
          logSafeError('receipt_delete_failure_state_update_failed', stateError, req.requestId);
        }
        return res.status(503).json({ message: 'Receipt file could not be removed. Retry deletion later.' });
      }
    }
    await Receipt.deleteOne({ _id: receipt._id, user: req.user.id, status: 'DELETING' });
    return res.status(204).end();
  } catch (error) {
    logSafeError('receipt_delete_failed', error, req.requestId);
    return res.status(500).json({ message: 'Receipt could not be deleted.' });
  }
}

export async function retryReceipt(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: 'Receipt not found.' });
  try {
    const receipt = await Receipt.findOneAndUpdate(
      { _id: req.params.id, user: req.user.id, status: 'FAILED', confirmedExpense: null },
      { $set: { status: 'UPLOADED', attempts: 0, nextAttemptAt: new Date(), lastError: '', processingStartedAt: null, processingToken: null } },
      { returnDocument: 'after' },
    );
    if (!receipt) return res.status(409).json({ message: 'This receipt cannot be retried. Reload its status or upload it again.' });
    res.status(202).json({ receipt: publicReceipt(receipt) });
  } catch (error) {
    logSafeError('receipt_retry_failed', error, req.requestId);
    res.status(500).json({ message: 'Receipt retry could not be queued.' });
  }
}

export async function listReceipts(req, res) {
  const parsedLimit = Number.parseInt(String(req.query.limit ?? ''), 10);
  const limit = Number.isFinite(parsedLimit) ? Math.min(100, Math.max(1, parsedLimit)) : 20;
  const filter = { user: req.user.id };
  if (req.query.cursor) {
    try {
      const cursor = JSON.parse(Buffer.from(String(req.query.cursor), 'base64url').toString('utf8'));
      const date = new Date(cursor.date);
      if (!mongoose.isValidObjectId(cursor.id) || !Number.isFinite(date.getTime())) return res.status(400).json({ message: 'Invalid pagination cursor.' });
      filter.$or = [{ createdAt: { $lt: date } }, { createdAt: date, _id: { $lt: cursor.id } }];
    } catch { return res.status(400).json({ message: 'Invalid pagination cursor.' }); }
  }
  try {
    const rows = await Receipt.find(filter).sort({ createdAt: -1, _id: -1 }).limit(limit + 1).lean();
    const hasMore = rows.length > limit;
    const items = (hasMore ? rows.slice(0, limit) : rows).map(publicReceipt);
    const last = rows.length > limit ? rows[limit - 1] : null;
    const nextCursor = last ? Buffer.from(JSON.stringify({ date: last.createdAt.toISOString(), id: String(last._id) })).toString('base64url') : null;
    res.json({ items, hasMore, nextCursor, pageSize: limit });
  } catch (error) {
    logSafeError('receipt_list_failed', error, req.requestId);
    res.status(500).json({ message: 'Receipts could not be loaded.' });
  }
}

export async function confirmReceipt(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: 'Receipt not found.' });
  let receipt;
  try { receipt = await Receipt.findOne({ _id: req.params.id, user: req.user.id }); }
  catch (error) { logSafeError('receipt_confirm_lookup_failed', error, req.requestId); return res.status(500).json({ message: 'Receipt could not be loaded.' }); }
  if (!receipt) return res.status(404).json({ message: 'Receipt not found.' });
  if (receipt.confirmedExpense) {
    try {
      const existing = await Expense.findOne({ _id: receipt.confirmedExpense, user: req.user.id }).lean();
      if (!existing) return res.status(409).json({ message: 'The linked expense is unavailable. Contact support.' });
      return res.status(200).json({ expense: publicExpense(existing), idempotentReplay: true });
    } catch (error) { logSafeError('receipt_link_lookup_failed', error, req.requestId); return res.status(500).json({ message: 'Expense confirmation could not be checked.' }); }
  }
  if (receipt.status !== 'PROCESSED') return res.status(409).json({ message: 'Wait until receipt processing is complete before confirming.' });
  const extractedFields = receipt.extracted?.toObject ? receipt.extracted.toObject() : receipt.extracted || {};
  const body = { ...extractedFields, ...req.body };
  const { fields, error } = validateExpensePayload(body, { timeZone: req.timeZone });
  if (error) return res.status(400).json({ message: error });
  let fingerprint;
  let reservation;
  let exactDuplicate = false;
  try {
    if (fields.category) {
      fields.category = await canonicalCategoryName(req.user.id, fields.category);
      if (!fields.category) return res.status(400).json({ message: 'Choose one of your categories or create it first.' });
    }
    reservation = randomUUID();
    const claimed = await Receipt.findOneAndUpdate(
      { _id: receipt._id, user: req.user.id, status: 'PROCESSED', confirmedExpense: null, confirmationLock: null },
      { $set: { confirmationLock: reservation } }, { returnDocument: 'after' },
    );
    if (!claimed) return res.status(409).json({ message: 'This receipt is already being confirmed. Refresh its status and retry.' });
    const user = await User.findById(req.user.id).select('currency').lean();
    if (!user) throw new Error('Owner account is unavailable.');
    const currency = supportedCurrencyOrFallback(claimed.extracted?.currency, user.currency);
    const normalized = normalizeFinancialRecord({ userId: req.user.id, source: 'RECEIPT', direction: 'DEBIT', date: fields.date, amount: fields.amount, currency, description: fields.title, merchant: fields.merchant });
    const normalizedMerchant = normalized.normalizedMerchant;
    fingerprint = normalized.fingerprint;
    let expense = await Expense.findOne({ user: req.user.id, dedupFingerprint: fingerprint }).lean();
    if (expense) exactDuplicate = true;
    if (!expense) {
      const matchDate = new Date(fields.date);
      const likely = await hasLikelyTransactionMatch(Expense, req.user.id, {
        date: matchDate, amount: fields.amount, currency, merchantKey: normalizedMerchant, reference: '',
      });
      expense = await Expense.create({
        ...fields,
        user: req.user.id,
        currency,
        merchant: normalized.merchant || fields.merchant || '',
        normalizedMerchant,
        ingestionSource: 'RECEIPT',
        inputMode: normalized.inputMode,
        dedupFingerprint: fingerprint,
        idempotencyKeyHash: hashIdempotencyKey(`receipt:${receipt.id}`),
        requestHash: hashRequestBody(fields),
        needsReview: Boolean(likely),
      });
    }
    await Receipt.updateOne({ _id: receipt._id, user: req.user.id, confirmationLock: reservation }, { $set: { confirmedExpense: expense._id }, $unset: { confirmationLock: 1 } });
    res.status(exactDuplicate ? 200 : 201).json({ expense: publicExpense(expense), likelyDuplicate: Boolean(expense.needsReview), exactDuplicate });
  } catch (error) {
    if (reservation) {
      try {
        await Receipt.updateOne(
          { _id: receipt._id, user: req.user.id, confirmationLock: reservation },
          { $unset: { confirmationLock: 1 } },
        );
      } catch { /* preserve the original confirmation error */ }
    }
    if (error.code === 11000) {
      try {
        const duplicate = fingerprint ? await Expense.findOne({ user: req.user.id, dedupFingerprint: fingerprint }).lean() : null;
        if (duplicate) {
          await Receipt.updateOne({ _id: receipt._id, user: req.user.id }, { $set: { confirmedExpense: duplicate._id } });
          return res.status(200).json({ expense: publicExpense(duplicate), idempotentReplay: true, exactDuplicate: true });
        }
      } catch { /* return the controlled duplicate error below */ }
    }
    logSafeError('receipt_confirmation_failed', error, req.requestId);
    res.status(500).json({ message: 'Receipt expense could not be confirmed.' });
  }
}

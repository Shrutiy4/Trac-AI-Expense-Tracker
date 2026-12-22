import mongoose from 'mongoose';
import Income from '../models/Income.js';
import { escapeRegex, INCOME_SOURCES, parseIncomeCursor, validateIncomePayload, validDate } from '../utils/incomeValidation.js';
import { hashIdempotencyKey, hashRequestBody, isValidIdempotencyKey } from '../utils/idempotency.js';
import { canonicalCategoryName } from '../services/categoryService.js';
import User from '../models/User.js';
import { normalizeFinancialRecord } from '../services/financialIngestion.js';
import { parseCalendarDateBound } from '../utils/utcDateRanges.js';
import { hasLikelyTransactionMatch } from '../services/duplicateDetection.js';
import { logSafeError } from '../utils/safeLogger.js';
import { INGESTION_SOURCE_SET } from '../constants/ingestionSources.js';

function publicIncome(income) {
  const value = income.toObject ? income.toObject() : income;
  delete value.idempotencyKeyHash;
  delete value.requestHash;
  delete value.dedupFingerprint;
  delete value.sourceImportId;
  return value;
}

async function replayIncome(user, keyHash, requestHash, res) {
  const existing = await Income.findOne({ user, idempotencyKeyHash: keyHash }).select('+requestHash');
  if (!existing) return false;
  if (existing.requestHash !== requestHash) {
    res.status(409).json({ message: 'This idempotency key was already used with different income data.' });
    return true;
  }
  res.status(200).json({ income: publicIncome(existing), idempotentReplay: true });
  return true;
}

function userObjectId(req, res) {
  if (!mongoose.isValidObjectId(req.user.id)) {
    res.status(401).json({ message: 'Invalid authenticated user.' });
    return null;
  }
  return new mongoose.Types.ObjectId(req.user.id);
}

export async function listIncome(req, res) {
  const user = userObjectId(req, res);
  if (!user) return;
  const requestedLimit = Number.parseInt(String(req.query.limit ?? ''), 10);
  const limit = Number.isFinite(requestedLimit) ? Math.min(100, Math.max(1, requestedLimit)) : 20;
  const filter = { user };
  if (req.query.review !== undefined) {
    if (!['true', 'false'].includes(String(req.query.review))) return res.status(400).json({ message: 'Invalid review status filter.' });
    filter.needsReview = req.query.review === 'true';
  }
  if (req.query.source !== undefined) {
    if (typeof req.query.source !== 'string' || !INCOME_SOURCES.includes(req.query.source)) return res.status(400).json({ message: 'Invalid income source filter.' });
    filter.source = req.query.source;
  }
  if (req.query.category !== undefined) {
    if (typeof req.query.category !== 'string' || req.query.category.length > 80) return res.status(400).json({ message: 'Invalid category filter.' });
    filter.category = req.query.category;
  }
  if (req.query.ingestionSource !== undefined) {
    if (typeof req.query.ingestionSource !== 'string' || !INGESTION_SOURCE_SET.has(req.query.ingestionSource)) return res.status(400).json({ message: 'Invalid ingestion source filter.' });
    filter.ingestionSource = req.query.ingestionSource;
  }
  if (req.query.from || req.query.to) {
    filter.date = {};
    if (req.query.from) {
      const from = parseCalendarDateBound(String(req.query.from), 'start', req.timeZone);
      if (!from) return res.status(400).json({ message: 'Invalid from date.' });
      filter.date.$gte = from;
    }
    if (req.query.to) {
      const to = parseCalendarDateBound(String(req.query.to), 'end', req.timeZone);
      if (!to) return res.status(400).json({ message: 'Invalid to date.' });
      filter.date.$lte = to;
    }
    if (filter.date.$gte && filter.date.$lte && filter.date.$gte > filter.date.$lte) return res.status(400).json({ message: 'From date must be on or before to date.' });
  }
  if (typeof req.query.search === 'string' && req.query.search.trim()) {
    const pattern = new RegExp(escapeRegex(req.query.search.trim().slice(0, 100)), 'i');
    filter.$or = [{ title: pattern }, { merchant: pattern }, { normalizedMerchant: pattern }, { category: pattern }, { notes: pattern }];
  }
  if (req.query.cursor) {
    const cursor = parseIncomeCursor(req.query.cursor, mongoose.isValidObjectId);
    if (!cursor) return res.status(400).json({ message: 'Invalid pagination cursor.' });
    filter.$and = [
      ...(filter.$or ? [{ $or: filter.$or }] : []),
      { $or: [{ date: { $lt: cursor.date } }, { date: cursor.date, _id: { $lt: new mongoose.Types.ObjectId(cursor.id) } }] },
    ];
    delete filter.$or;
  }

  try {
    const rows = await Income.find(filter).sort({ date: -1, _id: -1 }).limit(limit + 1).lean();
    const hasMore = rows.length > limit;
    const items = hasMore ? rows.slice(0, limit) : rows;
    const last = items.at(-1);
    const nextCursor = hasMore && last
      ? Buffer.from(JSON.stringify({ date: last.date.toISOString(), id: String(last._id) })).toString('base64url')
      : null;
    res.json({ items, pageSize: limit, hasMore, nextCursor });
  } catch (error) {
    logSafeError('income_list_failed', error, req.requestId);
    res.status(500).json({ message: 'Failed to fetch income.' });
  }
}

export async function markIncomeReviewed(req, res) {
  const user = userObjectId(req, res);
  if (!user) return;
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: 'Income record not found.' });
  try {
    const income = await Income.findOneAndUpdate(
      { _id: req.params.id, user },
      { $set: { needsReview: false } },
      { returnDocument: 'after', runValidators: true },
    ).lean();
    if (!income) return res.status(404).json({ message: 'Income record not found.' });
    res.json({ income, reviewed: true });
  } catch (error) {
    logSafeError('income_review_update_failed', error, req.requestId);
    res.status(500).json({ message: 'Income could not be marked reviewed.' });
  }
}

export async function createIncome(req, res) {
  const user = userObjectId(req, res);
  if (!user) return;
  const { fields, error } = validateIncomePayload(req.body || {}, { timeZone: req.timeZone });
  if (error) return res.status(400).json({ message: error });
  const idempotencyKey = req.get('Idempotency-Key');
  if (!isValidIdempotencyKey(idempotencyKey)) return res.status(400).json({ message: 'A valid Idempotency-Key header is required for income creation.' });
  const keyHash = hashIdempotencyKey(idempotencyKey);
  const requestHash = hashRequestBody(fields);
  try {
    if (fields.category) {
      fields.category = await canonicalCategoryName(user, fields.category);
      if (!fields.category) return res.status(400).json({ message: 'Choose one of your categories or create it first.' });
    }
    if (await replayIncome(user, keyHash, requestHash, res)) return;
    const account = await User.findById(user).select('currency').lean();
    if (!account) return res.status(401).json({ message: 'User account is unavailable.' });
    const normalized = normalizeFinancialRecord({ userId: user, source: 'MANUAL', direction: 'CREDIT', date: fields.date, amount: fields.amount, currency: account.currency || 'INR', description: fields.title, merchant: fields.merchant });
    const needsReview = await hasLikelyTransactionMatch(Income, user, {
      date: normalized.date, amount: normalized.amount, currency: normalized.currency,
      merchantKey: normalized.normalizedMerchant, reference: normalized.reference,
    });
    const income = await Income.create({ ...fields, currency: normalized.currency, merchant: normalized.merchant || fields.merchant, user, normalizedMerchant: normalized.normalizedMerchant, dedupFingerprint: normalized.fingerprint, idempotencyKeyHash: keyHash, requestHash, needsReview });
    res.status(201).json({ income: publicIncome(income) });
  } catch (err) {
    if (err.code === 11000) {
      try { if (await replayIncome(user, keyHash, requestHash, res)) return; } catch { /* handled below */ }
      return res.status(409).json({ message: 'A matching income record already exists. Review your income history before adding another.' });
    }
    logSafeError('income_create_failed', err, req.requestId);
    res.status(500).json({ message: 'Failed to save income.' });
  }
}

export async function getIncome(req, res) {
  const user = userObjectId(req, res);
  if (!user) return;
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: 'Income record not found.' });
  try {
    const income = await Income.findOne({ _id: req.params.id, user }).lean();
    if (!income) return res.status(404).json({ message: 'Income record not found.' });
    res.json({ income });
  } catch (error) {
    logSafeError('income_read_failed', error, req.requestId);
    res.status(500).json({ message: 'Failed to fetch income.' });
  }
}

export async function updateIncome(req, res) {
  const user = userObjectId(req, res);
  if (!user) return;
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: 'Income record not found.' });
  const { fields, error } = validateIncomePayload(req.body || {}, { partial: true, timeZone: req.timeZone });
  if (error) return res.status(400).json({ message: error });
  if (Object.keys(fields).length === 0) return res.status(400).json({ message: 'Provide at least one field to update.' });
  try {
    if (fields.category) {
      fields.category = await canonicalCategoryName(user, fields.category);
      if (!fields.category) return res.status(400).json({ message: 'Choose one of your categories or create it first.' });
    }
    const current = await Income.findOne({ _id: req.params.id, user }).lean();
    if (!current) return res.status(404).json({ message: 'Income record not found.' });
    const normalized = normalizeFinancialRecord({ userId: user, source: current.ingestionSource || 'MANUAL', direction: 'CREDIT', date: fields.date || current.date, amount: fields.amount ?? current.amount, currency: fields.currency || current.currency || 'INR', description: fields.title || current.title, merchant: fields.merchant ?? current.merchant, reference: current.externalReference });
    if (fields.merchant !== undefined || fields.title !== undefined) fields.merchant = normalized.merchant || fields.merchant || current.merchant;
    fields.normalizedMerchant = normalized.normalizedMerchant;
    fields.dedupFingerprint = normalized.fingerprint;
    const income = await Income.findOneAndUpdate({ _id: req.params.id, user }, { $set: fields }, { returnDocument: 'after', runValidators: true }).lean();
    if (!income) return res.status(404).json({ message: 'Income record not found.' });
    res.json({ income });
  } catch (err) {
    if (err.code === 11000) return res.status(409).json({ message: 'These income details match an existing transaction.' });
    logSafeError('income_update_failed', err, req.requestId);
    res.status(500).json({ message: 'Failed to update income.' });
  }
}

export async function deleteIncome(req, res) {
  const user = userObjectId(req, res);
  if (!user) return;
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: 'Income record not found.' });
  try {
    const deleted = await Income.findOneAndDelete({ _id: req.params.id, user });
    if (!deleted) return res.status(404).json({ message: 'Income record not found.' });
    res.status(200).json({ message: 'Income record deleted.' });
  } catch (error) {
    logSafeError('income_delete_failed', error, req.requestId);
    res.status(500).json({ message: 'Failed to delete income.' });
  }
}

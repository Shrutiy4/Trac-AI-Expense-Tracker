import Expense from "../models/Expense.js";
import mongoose from 'mongoose';
import Group from '../models/Group.js';
import User from '../models/User.js';
import { normalizeMerchant } from '../services/merchantNormalizer.js';
import { hashIdempotencyKey, hashRequestBody, isValidIdempotencyKey } from '../utils/idempotency.js';
import { validateExpensePayload } from '../utils/expenseValidation.js';
import { canonicalCategoryName } from '../services/categoryService.js';
import { normalizeFinancialRecord } from '../services/financialIngestion.js';
import { prepareManualExpense } from '../services/manualExpense.js';
import { parseCalendarDateBound } from '../utils/utcDateRanges.js';
import { hasLikelyTransactionMatch } from '../services/duplicateDetection.js';
import { addExpenseCursor, parseExpenseCursor } from '../utils/expenseCursor.js';
import { logSafeError } from '../utils/safeLogger.js';
import { INGESTION_SOURCE_SET } from '../constants/ingestionSources.js';

function publicExpense(expense) {
    const value = expense.toObject ? expense.toObject() : expense;
    delete value.idempotencyKeyHash;
    delete value.requestHash;
    delete value.dedupFingerprint;
    delete value.sourceImportId;
    return value;
}

async function replayResponse(userId, keyHash, requestHash, res) {
    const existing = await Expense.findOne({ user: userId, idempotencyKeyHash: keyHash }).select('+requestHash');
    if (!existing) return false;
    if (existing.requestHash !== requestHash) {
        res.status(409).json({ message: 'This idempotency key was already used with different expense data.' });
        return true;
    }
    res.status(200).json({ message: 'Expense request already processed.', expense: publicExpense(existing), idempotentReplay: true });
    return true;
}

export const getExpenses = async (req, res) => {
    try {
        const requestedLimit = Number.parseInt(String(req.query.limit ?? ''), 10);
        const limit = Number.isFinite(requestedLimit) ? Math.min(100, Math.max(1, requestedLimit)) : 50;
        const filter = { user: req.user.id };
        if (req.query.review !== undefined) {
          if (!['true', 'false'].includes(String(req.query.review))) return res.status(400).json({ message: 'Invalid review status filter.' });
          filter.needsReview = req.query.review === 'true';
        }
        if (typeof req.query.category === 'string' && req.query.category) filter.category = req.query.category.slice(0, 80);
        if (req.query.ingestionSource !== undefined) {
          if (typeof req.query.ingestionSource !== 'string' || !INGESTION_SOURCE_SET.has(req.query.ingestionSource)) return res.status(400).json({ message: 'Invalid ingestion source filter.' });
          filter.ingestionSource = req.query.ingestionSource;
        }
        if (typeof req.query.group === 'string' && req.query.group) filter.group = req.query.group === 'Ungrouped' ? { $in: [null, ''] } : req.query.group.slice(0, 80);
        if (typeof req.query.search === 'string' && req.query.search.trim()) {
          const escaped = req.query.search.trim().slice(0, 100).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          const pattern = new RegExp(escaped, 'i');
          filter.$or = [{ title: pattern }, { merchant: pattern }, { normalizedMerchant: pattern }, { category: pattern }, { notes: pattern }];
        }
        if (req.query.from || req.query.to) {
        filter.date = {};
          if (req.query.from) { const start = parseCalendarDateBound(String(req.query.from), 'start', req.timeZone); if (!start) return res.status(400).json({ message: 'Invalid start date.' }); filter.date.$gte = start; }
          if (req.query.to) { const end = parseCalendarDateBound(String(req.query.to), 'end', req.timeZone); if (!end) return res.status(400).json({ message: 'Invalid end date.' }); filter.date.$lte = end; }
          if (filter.date.$gte && filter.date.$lte && filter.date.$gte > filter.date.$lte) return res.status(400).json({ message: 'Start date must be on or before end date.' });
        }
        if (req.query.cursor) {
          const cursor = parseExpenseCursor(req.query.cursor);
          if (!cursor) return res.status(400).json({ message: 'Invalid pagination cursor.' });
          addExpenseCursor(filter, cursor);
        }
        const rows = await Expense.find(filter).sort({ date: -1, _id: -1 }).limit(limit + 1).lean();
        const hasMore = rows.length > limit;
        const expenses = hasMore ? rows.slice(0, limit) : rows;
        const last = expenses.at(-1);
        const nextCursor = hasMore && last ? Buffer.from(JSON.stringify({ date: new Date(last.date).toISOString(), id: String(last._id) })).toString('base64url') : null;
        res.json({ items: expenses, hasMore, nextCursor, pageSize: limit });
    } catch (error) {
        logSafeError('expense_list_failed', error, req.requestId);
        res.status(500).json({ message: 'Failed to fetch expenses' });
    }
    
};

export const getExpense = async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: 'Expense not found' });
    try {
        const expense = await Expense.findOne({ _id: req.params.id, user: req.user.id });
        if (!expense) {
            return res.status(404).json({ message: 'Expense not found' });
        }
        res.json(expense);
    } catch (error) {
        logSafeError('expense_read_failed', error, req.requestId);
        res.status(500).json({ message: 'Failed to fetch expense.' });
    }
};

export const addExpense = async (req, res) => {
  const { fields, error } = validateExpensePayload(req.body || {}, { timeZone: req.timeZone });
  if (error) return res.status(400).json({ message: error });
  const idempotencyKey = req.get('Idempotency-Key');
  if (!isValidIdempotencyKey(idempotencyKey)) return res.status(400).json({ message: 'A valid Idempotency-Key header is required for expense creation.' });
  const keyHash = hashIdempotencyKey(idempotencyKey);
  const requestHash = hashRequestBody(fields);
  const userId = req.user.id;
  try {
    if (fields.category) {
      fields.category = await canonicalCategoryName(userId, fields.category);
      if (!fields.category) return res.status(400).json({ message: 'Choose one of your categories or create it first.' });
    }
    if (await replayResponse(userId, keyHash, requestHash, res)) return;
    const user = await User.findById(userId).select('currency').lean();
    if (!user) return res.status(401).json({ message: 'User account is unavailable.' });
    const financialFields = prepareManualExpense(fields, userId, user.currency || 'INR');
    const needsReview = await hasLikelyTransactionMatch(Expense, userId, {
      date: fields.date, amount: fields.amount, currency: financialFields.currency,
      merchantKey: financialFields.normalizedMerchant, reference: '',
    });
    const newExpense = new Expense({
      ...fields,
      user: userId,
      currency: financialFields.currency,
      idempotencyKeyHash: keyHash,
      requestHash,
      ...financialFields,
      needsReview,
    });

    await newExpense.save();
    res.status(201).json({ message: 'Expense added', expense: publicExpense(newExpense) });
  } catch (error) {
    if (error.code === 11000) {
      try { if (await replayResponse(userId, keyHash, requestHash, res)) return; } catch { /* handled below */ }
      return res.status(409).json({ message: 'A matching expense already exists. Review your expense history before adding another.' });
    }
    logSafeError('expense_create_failed', error, req.requestId);
    res.status(500).json({ message: 'Error adding expense' });
  }
};

export const updateExpense = async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: 'Expense not found' });
    try {
        const { fields: updates, error } = validateExpensePayload(req.body || {}, { partial: true, timeZone: req.timeZone });
        if (error) return res.status(400).json({ message: error });
        if (updates.category) {
            updates.category = await canonicalCategoryName(req.user.id, updates.category);
            if (!updates.category) return res.status(400).json({ message: 'Choose one of your categories or create it first.' });
        }
        if (updates.merchant !== undefined) {
            const merchantResult = updates.merchant ? normalizeMerchant(updates.merchant) : null;
            updates.merchant = merchantResult?.canonicalName || updates.merchant;
            updates.normalizedMerchant = merchantResult?.normalizedKey || '';
        }
        const current = await Expense.findOne({ _id: req.params.id, user: req.user.id });
        if (!current) return res.status(404).json({ message: 'Expense not found' });
        const normalized = normalizeFinancialRecord({ userId: req.user.id, source: current.ingestionSource || 'MANUAL', direction: 'DEBIT', date: updates.date || current.date, amount: updates.amount ?? current.amount, currency: current.currency || 'INR', description: updates.title || current.title, merchant: updates.merchant ?? current.merchant, reference: current.externalReference });
        if (updates.merchant !== undefined || updates.title !== undefined) updates.merchant = normalized.merchant || updates.merchant || current.merchant;
        updates.normalizedMerchant = normalized.normalizedMerchant;
        updates.dedupFingerprint = normalized.fingerprint;
        const updated = await Expense.findOneAndUpdate({ _id: req.params.id, user: req.user.id }, { $set: updates }, { returnDocument: 'after', runValidators: true });
        if (!updated) return res.status(404).json({ message: 'Expense not found' });
        res.json(updated);
    } catch (error) {
        if (error.code === 11000) return res.status(409).json({ message: 'These expense details match an existing transaction. Review the record before saving.' });
        logSafeError('expense_update_failed', error, req.requestId);
        res.status(500).json({ message: 'Failed to update expense.' });
    }
};

// DELETE an expense
export const deleteExpense = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: 'Expense not found' });
  try {
    const expense = await Expense.findOneAndDelete({ _id: req.params.id, user: req.user.id });
    if (!expense) return res.status(404).json({ message: 'Expense not found' });
    res.json({ message: "Expense deleted" });
  } catch (error) {
        logSafeError('expense_delete_failed', error, req.requestId);
    res.status(500).json({ message: "Error deleting expense" });
  }
};

export const markExpenseReviewed = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: 'Expense not found' });
  try {
    const expense = await Expense.findOneAndUpdate(
      { _id: req.params.id, user: req.user.id },
      { $set: { needsReview: false } },
      { returnDocument: 'after', runValidators: true },
    );
    if (!expense) return res.status(404).json({ message: 'Expense not found' });
    res.json({ expense: publicExpense(expense), reviewed: true });
  } catch (error) {
    logSafeError('expense_review_update_failed', error, req.requestId);
    res.status(500).json({ message: 'Expense could not be marked reviewed.' });
  }
};


export const createGroup = async (req, res) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const userId = req.user.id;

  if (!name || name.length > 50) return res.status(400).json({ message: 'Group name must contain 1 to 50 characters.' });

  try {
    const group = await Group.findOne({ createdBy: userId, nameKey: name.normalize('NFKC').toLowerCase() });
    if (group) return res.status(409).json({ message: 'Group already exists' });

    const newGroup = new Group({ createdBy: userId, name });
    await newGroup.save();

    res.status(201).json(newGroup);
  } catch (err) {
    if (err.code === 11000) return res.status(409).json({ message: 'Group already exists' });
    logSafeError('expense_review_lookup_failed', err, req.requestId);
    res.status(500).json({ message: 'Failed to create group' });
  }
};


export const getAllGroups = async (req, res) => {
  try {
    const userId = req.user.id;

    const usedGroups = await Expense.distinct('group', { user: userId, group: { $ne: null } });

    const allGroups = await Group.find({ createdBy: userId }).lean();
    const usedGroupSet = new Set(usedGroups);

    const filtered = allGroups.filter((g) => usedGroupSet.has(g.name));
    res.json([...new Set([...filtered.map((g) => g.name), ...usedGroups])].sort());
  } catch (err) {
    logSafeError('expense_groups_failed', err, req.requestId);
    res.status(500).json({ message: "Failed to fetch groups" });
  }
};


export const getAllCategories = async (req, res) => {
  try {
    const userId = req.user.id;
    const usedCategories = await Expense.distinct('category', { user: userId });

    res.json(usedCategories.sort());
  } catch (err) {
    logSafeError('expense_categories_failed', err, req.requestId);
    res.status(500).json({ message: "Failed to fetch categories" });
  }
};

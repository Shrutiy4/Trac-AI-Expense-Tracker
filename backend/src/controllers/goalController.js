import mongoose from 'mongoose';
import Goal from '../models/Goal.js';
import { calculateGoal, validateGoalContribution, validateGoalPayload } from '../utils/goalCalculations.js';
import { hashIdempotencyKey, hashRequestBody, isValidIdempotencyKey } from '../utils/idempotency.js';
import User from '../models/User.js';
import { logSafeError } from '../utils/safeLogger.js';

function serialize(goal) {
  const value = goal.toObject ? goal.toObject() : goal;
  delete value.idempotencyKeyHash;
  delete value.requestHash;
  const target = Number(value.targetAmount);
  const saved = Number(value.savedAmount);
  return { ...value, targetAmount: target, savedAmount: saved, ...calculateGoal(target, saved, value.deadline) };
}

function authenticatedOwner(req, res) {
  if (!mongoose.isValidObjectId(req.user.id)) {
    res.status(401).json({ message: 'Invalid authenticated user.' });
    return null;
  }
  return new mongoose.Types.ObjectId(req.user.id);
}

export async function listGoals(req, res) {
  const user = authenticatedOwner(req, res);
  if (!user) return;
  const rawLimit = Number.parseInt(String(req.query.limit ?? ''), 10);
  const limit = Number.isFinite(rawLimit) ? Math.min(100, Math.max(1, rawLimit)) : 20;
  const filter = { user };
  if (req.query.status) {
    if (!['ACTIVE', 'COMPLETE'].includes(req.query.status)) return res.status(400).json({ message: 'Invalid goal status.' });
    filter.status = req.query.status;
  }
  if (req.query.cursor) {
    let cursor;
    try { cursor = JSON.parse(Buffer.from(String(req.query.cursor), 'base64url').toString('utf8')); } catch { return res.status(400).json({ message: 'Invalid pagination cursor.' }); }
    if (!cursor || typeof cursor !== 'object') return res.status(400).json({ message: 'Invalid pagination cursor.' });
    const createdAt = new Date(cursor.createdAt);
    if (Number.isNaN(createdAt.getTime()) || !mongoose.isValidObjectId(cursor.id)) return res.status(400).json({ message: 'Invalid pagination cursor.' });
    filter.$or = [{ createdAt: { $lt: createdAt } }, { createdAt, _id: { $lt: new mongoose.Types.ObjectId(cursor.id) } }];
  }
  try {
    const rows = await Goal.find(filter).sort({ createdAt: -1, _id: -1 }).limit(limit + 1).lean();
    const hasMore = rows.length > limit;
    const items = (hasMore ? rows.slice(0, limit) : rows).map(serialize);
    const last = items.at(-1);
    const nextCursor = hasMore && last ? Buffer.from(JSON.stringify({ createdAt: last.createdAt.toISOString(), id: String(last._id) })).toString('base64url') : null;
    res.json({ items, pageSize: limit, hasMore, nextCursor });
  } catch (error) {
    logSafeError('goal_list_failed', error, req.requestId);
    res.status(500).json({ message: 'Failed to fetch goals.' });
  }
}

export async function createGoal(req, res) {
  const user = authenticatedOwner(req, res);
  if (!user) return;
  const { fields, error } = validateGoalPayload(req.body || {}, { timeZone: req.timeZone });
  if (error) return res.status(400).json({ message: error });
  const key = req.get('Idempotency-Key');
  if (!isValidIdempotencyKey(key)) return res.status(400).json({ message: 'A valid Idempotency-Key header is required for goal creation.' });
  const keyHash = hashIdempotencyKey(key);
  const requestHash = hashRequestBody(fields);
  const status = fields.savedAmount >= fields.targetAmount ? 'COMPLETE' : 'ACTIVE';
  try {
    const previous = await Goal.findOne({ user, idempotencyKeyHash: keyHash }).select('+requestHash');
    if (previous) {
      if (previous.requestHash !== requestHash) return res.status(409).json({ message: 'This idempotency key was already used with different goal data.' });
      return res.status(200).json({ goal: serialize(previous), idempotentReplay: true });
    }
    const account = await User.findById(user).select('currency').lean();
    if (!account) return res.status(401).json({ message: 'User account is unavailable.' });
    const goal = await Goal.create({ ...fields, deadlineTimeZone: req.timeZone || 'UTC', currency: account.currency || 'INR', user, status, idempotencyKeyHash: keyHash, requestHash });
    res.status(201).json({ goal: serialize(goal) });
  } catch (err) {
    if (err.code === 11000) {
      try {
        const previous = await Goal.findOne({ user, idempotencyKeyHash: keyHash }).select('+requestHash');
        if (previous?.requestHash === requestHash) return res.status(200).json({ goal: serialize(previous), idempotentReplay: true });
      } catch { /* the unique-index conflict is still reported below */ }
      return res.status(409).json({ message: 'A goal creation request with this key is already being processed.' });
    }
    logSafeError('goal_create_failed', err, req.requestId);
    res.status(500).json({ message: 'Failed to save goal.' });
  }
}

export async function updateGoal(req, res) {
  const user = authenticatedOwner(req, res);
  if (!user) return;
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: 'Goal not found.' });
  const { fields, error } = validateGoalPayload(req.body || {}, { partial: true, timeZone: req.timeZone });
  if (error) return res.status(400).json({ message: error });
  if (Object.keys(fields).length === 0) return res.status(400).json({ message: 'Provide at least one field to update.' });
  try {
    const existing = await Goal.findOne({ _id: req.params.id, user });
    if (!existing) return res.status(404).json({ message: 'Goal not found.' });
    const nextTarget = fields.targetAmount ?? existing.targetAmount;
    const nextSaved = fields.savedAmount ?? existing.savedAmount;
    if (nextSaved > nextTarget) return res.status(400).json({ message: 'Saved amount cannot exceed the target.' });
    const status = nextSaved >= nextTarget ? 'COMPLETE' : 'ACTIVE';
    const goal = await Goal.findOneAndUpdate({ _id: req.params.id, user }, {
      $set: {
        ...fields,
        ...(fields.deadline ? { deadlineTimeZone: req.timeZone || 'UTC' } : {}),
        status,
      },
    }, { returnDocument: 'after', runValidators: true });
    res.json({ goal: serialize(goal) });
  } catch (err) {
    logSafeError('goal_update_failed', err, req.requestId);
    res.status(500).json({ message: 'Failed to update goal.' });
  }
}

export async function completeGoal(req, res) {
  const user = authenticatedOwner(req, res);
  if (!user) return;
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: 'Goal not found.' });
  try {
    const goal = await Goal.findOne({ _id: req.params.id, user });
    if (!goal) return res.status(404).json({ message: 'Goal not found.' });
    goal.savedAmount = goal.targetAmount;
    goal.status = 'COMPLETE';
    await goal.save();
    res.json({ goal: serialize(goal) });
  } catch (error) {
    logSafeError('goal_complete_failed', error, req.requestId);
    res.status(500).json({ message: 'Failed to complete goal.' });
  }
}

export async function addGoalContribution(req, res) {
  const user = authenticatedOwner(req, res);
  if (!user) return;
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: 'Goal not found.' });
  const { fields, error } = validateGoalContribution(req.body);
  if (error) return res.status(400).json({ message: error });
  const { amount, expectedSavedAmount } = fields;
  try {
    const existing = await Goal.findOne({ _id: req.params.id, user });
    if (!existing) return res.status(404).json({ message: 'Goal not found.' });
    if (existing.status !== 'ACTIVE') return res.status(409).json({ message: 'This goal is already complete.' });
    if (Number(existing.savedAmount) !== expectedSavedAmount) return res.status(409).json({ message: 'Goal progress changed. The latest amount has been loaded; review it before adding funds again.' });
    const nextSavedAmount = Math.round((expectedSavedAmount + amount + Number.EPSILON) * 100) / 100;
    if (nextSavedAmount > Number(existing.targetAmount)) return res.status(400).json({ message: 'Contribution cannot exceed the remaining goal amount.' });

    const goal = await Goal.findOneAndUpdate(
      {
        _id: existing._id,
        user,
        status: 'ACTIVE',
        savedAmount: expectedSavedAmount,
        $expr: { $lte: [{ $add: ['$savedAmount', amount] }, '$targetAmount'] },
      },
      [
        { $set: { savedAmount: { $round: [{ $add: ['$savedAmount', amount] }, 2] } } },
        { $set: { status: { $cond: [{ $gte: ['$savedAmount', '$targetAmount'] }, 'COMPLETE', 'ACTIVE'] } } },
      ],
      { returnDocument: 'after', updatePipeline: true },
    );
    if (!goal) return res.status(409).json({ message: 'Goal progress changed. Reload the goal and try again.' });
    res.json({ goal: serialize(goal) });
  } catch (error) {
    logSafeError('goal_contribution_failed', error, req.requestId);
    res.status(500).json({ message: 'Failed to add funds to this goal.' });
  }
}

export async function deleteGoal(req, res) {
  const user = authenticatedOwner(req, res);
  if (!user) return;
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: 'Goal not found.' });
  try {
    const deleted = await Goal.findOneAndDelete({ _id: req.params.id, user });
    if (!deleted) return res.status(404).json({ message: 'Goal not found.' });
    res.json({ message: 'Goal deleted.' });
  } catch (error) {
    logSafeError('goal_delete_failed', error, req.requestId);
    res.status(500).json({ message: 'Failed to delete goal.' });
  }
}

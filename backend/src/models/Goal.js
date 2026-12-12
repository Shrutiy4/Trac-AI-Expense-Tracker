import mongoose from 'mongoose';
import { SUPPORTED_CURRENCIES } from '../utils/currencies.js';

const goalSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  title: { type: String, required: true, trim: true, maxlength: 100 },
  targetAmount: { type: Number, required: true, min: 0.01 },
  savedAmount: { type: Number, required: true, min: 0, default: 0 },
  deadline: { type: Date, required: true },
  deadlineTimeZone: { type: String, trim: true, maxlength: 80, default: 'UTC' },
  currency: { type: String, uppercase: true, trim: true, enum: SUPPORTED_CURRENCIES, default: 'INR' },
  notes: { type: String, trim: true, maxlength: 1000, default: '' },
  status: { type: String, enum: ['ACTIVE', 'COMPLETE'], default: 'ACTIVE', required: true },
  idempotencyKeyHash: { type: String, select: false },
  requestHash: { type: String, select: false },
}, { timestamps: true });

goalSchema.index({ user: 1, status: 1, createdAt: -1, _id: -1 });
goalSchema.index({ user: 1, deadline: 1, status: 1 });
goalSchema.index({ user: 1, idempotencyKeyHash: 1 }, { unique: true, partialFilterExpression: { idempotencyKeyHash: { $type: 'string' } } });

export default mongoose.model('Goal', goalSchema);

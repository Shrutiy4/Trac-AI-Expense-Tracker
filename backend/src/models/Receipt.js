import mongoose from 'mongoose';
import { SUPPORTED_CURRENCIES } from '../utils/currencies.js';

const receiptSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  originalName: { type: String, required: true, maxlength: 180 },
  mimeType: { type: String, enum: ['image/jpeg', 'image/png', 'image/webp'], required: true },
  filePath: { type: String, required: true, select: false },
  fileSize: { type: Number, required: true, min: 1, max: 5 * 1024 * 1024 },
  status: { type: String, enum: ['UPLOADED', 'PROCESSING', 'PROCESSED', 'FAILED', 'DELETING', 'DELETE_FAILED'], default: 'UPLOADED', required: true },
  attempts: { type: Number, default: 0 },
  processingToken: { type: String, default: null, select: false },
  nextAttemptAt: { type: Date, default: Date.now },
  processingStartedAt: { type: Date, default: null },
  lastError: { type: String, maxlength: 300, default: '' },
  deletionError: { type: String, maxlength: 200, default: '' },
  extracted: {
    title: { type: String, maxlength: 120, default: '' },
    amount: { type: Number, min: 0, default: null },
    date: { type: Date, default: null },
    merchant: { type: String, maxlength: 120, default: '' },
    category: { type: String, maxlength: 80, default: '' },
    currency: { type: String, uppercase: true, enum: SUPPORTED_CURRENCIES, default: 'INR' },
  },
  confirmedExpense: { type: mongoose.Schema.Types.ObjectId, ref: 'Expense', default: null },
  confirmationLock: { type: String, default: null, select: false },
}, { timestamps: true });

receiptSchema.index({ user: 1, createdAt: -1, _id: -1 });
receiptSchema.index({ user: 1, status: 1, confirmedExpense: 1 });
receiptSchema.index({ status: 1, nextAttemptAt: 1, createdAt: 1 });

export default mongoose.model('Receipt', receiptSchema);

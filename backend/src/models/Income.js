import mongoose from 'mongoose';
import { INCOME_SOURCES } from '../utils/incomeValidation.js';
import { SUPPORTED_CURRENCIES } from '../utils/currencies.js';
import { INGESTION_SOURCES } from '../constants/ingestionSources.js';

const incomeSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    title: { type: String, required: true, trim: true, maxlength: 120 },
    amount: {
      type: Number,
      required: true,
      min: 0.01,
      validate: { validator: Number.isFinite, message: 'Amount must be a finite number' },
      set: (value) => Math.round(Number(value) * 100) / 100,
    },
    source: { type: String, enum: INCOME_SOURCES, default: 'Other', required: true },
    category: { type: String, trim: true, maxlength: 80, default: '' },
    merchant: { type: String, trim: true, maxlength: 120, default: '' },
    normalizedMerchant: { type: String, trim: true, lowercase: true, default: '' },
    ingestionSource: { type: String, enum: INGESTION_SOURCES, default: 'MANUAL' },
    sourceImportId: { type: mongoose.Schema.Types.ObjectId, ref: 'CsvImport', default: null, select: false },
    externalReference: { type: String, trim: true, maxlength: 160, default: '' },
    dedupFingerprint: { type: String, trim: true, select: false },
    idempotencyKeyHash: { type: String, select: false },
    requestHash: { type: String, select: false },
    needsReview: { type: Boolean, default: false },
    date: { type: Date, required: true, default: Date.now },
    currency: { type: String, uppercase: true, trim: true, enum: SUPPORTED_CURRENCIES, default: 'INR' },
    notes: { type: String, trim: true, maxlength: 1000, default: '' },
  },
  { timestamps: true }
);

incomeSchema.index({ user: 1, date: -1, _id: -1 });
incomeSchema.index({ user: 1, needsReview: 1, date: -1, _id: -1 });
incomeSchema.index({ user: 1, ingestionSource: 1, date: -1, _id: -1 });
incomeSchema.index({ user: 1, currency: 1, date: -1, _id: -1 });
incomeSchema.index({ user: 1, source: 1, date: -1, _id: -1 });
incomeSchema.index({ user: 1, category: 1, date: -1, _id: -1 });
incomeSchema.index({ user: 1, normalizedMerchant: 1, amount: 1, date: -1 });
incomeSchema.index({ user: 1, externalReference: 1, date: -1 });
incomeSchema.index({ user: 1, dedupFingerprint: 1 }, { unique: true, partialFilterExpression: { dedupFingerprint: { $type: 'string' } } });
incomeSchema.index({ user: 1, idempotencyKeyHash: 1 }, { unique: true, partialFilterExpression: { idempotencyKeyHash: { $type: 'string' } } });

export default mongoose.model('Income', incomeSchema);

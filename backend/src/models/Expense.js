import mongoose from "mongoose";
import { SUPPORTED_CURRENCIES } from '../utils/currencies.js';
import { INGESTION_SOURCES, INPUT_MODES } from '../constants/ingestionSources.js';

const expenseSchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
  },
  title: { type: String, required: true, trim: true, maxlength: 120 },
  amount: { type: Number,
    required: true,
    set: v => Math.round(v * 100) / 100  // Ensures 2 decimal places 
  },
  currency: { type: String, uppercase: true, trim: true, enum: SUPPORTED_CURRENCIES, default: 'INR' },
  category: { type: String },
  date: { type: Date, default: Date.now },
  merchant: { type: String },
  normalizedMerchant: { type: String, trim: true, lowercase: true, default: '' },
  ingestionSource: { type: String, enum: INGESTION_SOURCES, default: 'MANUAL' },
  sourceImportId: { type: mongoose.Schema.Types.ObjectId, ref: 'CsvImport', default: null, select: false },
  externalReference: { type: String, trim: true, maxlength: 160, default: '' },
  dedupFingerprint: { type: String, trim: true, select: false },
  idempotencyKeyHash: { type: String, select: false },
  requestHash: { type: String, select: false },
  needsReview: { type: Boolean, default: false },
  paymentMethod: { type: String }, // e.g., "Credit Card", "Cash"
  notes: { type: String, trim: true, maxlength: 500, default: '' },
  inputMode: {
    type: String,
    enum: INPUT_MODES,
    default: "Manual Entry",
  },
  group: { type: String },
});

expenseSchema.index({ user: 1, normalizedMerchant: 1, date: -1 });
expenseSchema.index({ user: 1, normalizedMerchant: 1, amount: 1, date: -1 });
expenseSchema.index({ user: 1, externalReference: 1, date: -1 });
expenseSchema.index({ user: 1, date: -1, _id: -1 });
expenseSchema.index({ user: 1, needsReview: 1, date: -1, _id: -1 });
expenseSchema.index({ user: 1, ingestionSource: 1, date: -1, _id: -1 });
expenseSchema.index({ user: 1, currency: 1, date: -1, _id: -1 });
expenseSchema.index({ user: 1, category: 1, date: -1, _id: -1 });
expenseSchema.index({ user: 1, dedupFingerprint: 1 }, { unique: true, partialFilterExpression: { dedupFingerprint: { $type: 'string' } } });
expenseSchema.index({ user: 1, idempotencyKeyHash: 1 }, { unique: true, partialFilterExpression: { idempotencyKeyHash: { $type: 'string' } } });

const Expense = mongoose.model("Expense", expenseSchema);

export default Expense;

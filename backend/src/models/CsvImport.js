import mongoose from 'mongoose';
import { SUPPORTED_CURRENCIES } from '../utils/currencies.js';

const csvImportSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  originalName: { type: String, required: true, maxlength: 180 },
  filePath: { type: String, required: true, select: false },
  mapping: { type: mongoose.Schema.Types.Mixed, required: true, select: false },
  currency: { type: String, uppercase: true, enum: SUPPORTED_CURRENCIES, required: true },
  timeZone: { type: String, trim: true, maxlength: 80, default: 'UTC' },
  status: { type: String, enum: ['QUEUED', 'PROCESSING', 'COMPLETED', 'FAILED', 'CANCELLED'], default: 'QUEUED', required: true },
  attempts: { type: Number, default: 0 },
  nextAttemptAt: { type: Date, default: Date.now },
  processingStartedAt: { type: Date, default: null },
  lockToken: { type: String, default: null, select: false },
  result: {
    totalRows: { type: Number, default: 0 }, created: { type: Number, default: 0 }, imported: { type: Number, default: 0 },
    duplicates: { type: Number, default: 0 }, likelyDuplicates: { type: Number, default: 0 }, failed: { type: Number, default: 0 },
    failedRows: [{ row: Number, reason: { type: String, maxlength: 300 } }], failedRowsTruncated: { type: Boolean, default: false },
  },
  lastError: { type: String, maxlength: 300, default: '' },
}, { timestamps: true });

csvImportSchema.index({ user: 1, createdAt: -1, _id: -1 });
csvImportSchema.index({ user: 1, status: 1, updatedAt: -1, _id: -1 });
csvImportSchema.index({ status: 1, createdAt: 1 });

export default mongoose.model('CsvImport', csvImportSchema);

import { mkdirSync } from 'node:fs';
import { mkdir, rename, unlink } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import multer from 'multer';
import User from '../models/User.js';
import CsvImport from '../models/CsvImport.js';
import { CsvParseError, previewCsv } from '../services/csvParser.js';
import { logSafeError } from '../utils/safeLogger.js';
import { releaseIngestionLease, renewIngestionLease } from '../middleware/ingestionLease.js';
import { createOwnerStatusStream } from '../services/ownerStatusStream.js';

export const streamCsvImport = createOwnerStatusStream({
  isValidId: (id) => /^[a-f\d]{24}$/i.test(id),
  terminalStatuses: ['COMPLETED', 'FAILED', 'CANCELLED'],
  loadStatus: async (id, userId) => {
    const job = await CsvImport.findOne({ _id: id, user: userId }).select('-filePath -mapping').lean();
    return job && { id: String(job._id), originalName: job.originalName, status: job.status, result: job.result, error: job.lastError, createdAt: job.createdAt, updatedAt: job.updatedAt };
  },
});

const uploadDirectory = path.join(os.tmpdir(), 'trac-csv-imports');
mkdirSync(uploadDirectory, { recursive: true });
const backendDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, callback) => callback(null, uploadDirectory),
    filename: (_req, _file, callback) => callback(null, `${randomUUID()}.csv`),
  }),
  // busboy emits partsLimit as soon as it reaches the configured value.
  // Set one above the intended maximum; files/fields still enforce their own exact caps.
  limits: { fileSize: 10 * 1024 * 1024, files: 1, fields: 1, fieldSize: 16 * 1024, fieldNameSize: 80, parts: 3 },
  fileFilter: (_req, file, callback) => {
    const extensionOk = path.extname(file.originalname).toLowerCase() === '.csv';
    const mimeOk = ['text/csv', 'text/plain', 'application/csv', 'application/x-csv', 'text/comma-separated-values', 'application/vnd.ms-excel', 'application/octet-stream'].includes(file.mimetype);
    if (!extensionOk || !mimeOk) return callback(new Error('Upload a CSV file only.'));
    callback(null, true);
  },
});

export function receiveCsv(req, res, next) {
  upload.single('file')(req, res, async (error) => {
    if (!error) return next();
    await releaseIngestionLease(req);
    const tooLarge = error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE';
    if (tooLarge) return res.status(413).json({ message: 'CSV must be 10 MB or smaller.' });
    if (error.message === 'Upload a CSV file only.') return res.status(400).json({ message: error.message });
    if (error instanceof multer.MulterError) {
      logSafeError('csv_multipart_rejected', error, req.requestId);
      return res.status(400).json({ message: 'Upload one valid CSV file.' });
    }
    logSafeError('csv_upload_receive_failed', error, req.requestId);
    return res.status(500).json({ message: 'CSV upload could not be accepted.' });
  });
}

async function removeTempFile(file) {
  if (!file?.path) return;
  try { await unlink(file.path); } catch (error) { if (error.code !== 'ENOENT') logSafeError('csv_temp_file_cleanup_failed', error); }
}

function suggestMappings(headers) {
  const find = (terms) => {
    const index = headers.findIndex((header) => terms.some((term) => header.toLowerCase().replace(/[^a-z0-9]/g, '').includes(term)));
    return index < 0 ? null : index;
  };
  return {
    dateIndex: find(['date', 'transactiondate', 'valuedate']),
    descriptionIndex: find(['description', 'details', 'narration', 'merchant', 'particulars']),
    amountIndex: find(['amount', 'transactionamount']),
    debitIndex: find(['debit', 'withdrawal', 'paidout']),
    creditIndex: find(['credit', 'deposit', 'paidin']),
    categoryIndex: find(['category']),
    referenceIndex: find(['reference', 'refno', 'transactionid', 'rrn']),
    incomeSourceIndex: find(['incomesource', 'creditsource']),
  };
}

export async function previewCsvUpload(req, res) {
  if (!req.file) {
    await releaseIngestionLease(req);
    return res.status(400).json({ message: 'Choose a CSV file to preview.' });
  }
  try {
    const preview = await previewCsv(req.file.path);
    res.json({ ...preview, columns: preview.headers.map((name, index) => ({ name, index })), suggestedMapping: suggestMappings(preview.headers) });
  } catch (error) {
    if (error instanceof CsvParseError) return res.status(error.code === 'ROW_LIMIT' ? 413 : 400).json({ message: error.message });
    logSafeError('csv_preview_failed', error, req.requestId);
    return res.status(500).json({ message: 'Could not read this CSV.' });
  } finally {
    await removeTempFile(req.file);
    await releaseIngestionLease(req);
  }
}

export async function importCsvUpload(req, res) {
  if (!req.file) {
    await releaseIngestionLease(req);
    return res.status(400).json({ message: 'Choose a CSV file to import.' });
  }
  let mapping;
  let storedPath;
  try {
    try {
      mapping = typeof req.body.mapping === 'string' ? JSON.parse(req.body.mapping) : req.body.mapping;
    } catch {
      return res.status(400).json({ message: 'Column mapping must be valid JSON.' });
    }
    if (!mapping || typeof mapping !== 'object') return res.status(400).json({ message: 'Column mapping is required.' });
    const user = await User.findOne({ _id: req.user.id, deletionRequestedAt: null }).select('currency +deletionRequestedAt').lean();
    if (!user) return res.status(401).json({ message: 'User not found.' });
    const jobDirectory = path.join(backendDirectory, 'uploads', 'csv-imports');
    await mkdir(jobDirectory, { recursive: true });
    const jobId = randomUUID();
    storedPath = path.join(jobDirectory, `${jobId}.csv`);
    await rename(req.file.path, storedPath);
    if (!await renewIngestionLease(req)) {
      await unlink(storedPath).catch(() => {});
      storedPath = null;
      return res.status(410).json({ message: 'This account is being deleted.' });
    }
    const job = await CsvImport.create({ user: req.user.id, originalName: path.basename(req.file.originalname).slice(0, 180), filePath: storedPath, mapping, currency: user.currency || 'INR', timeZone: req.timeZone || 'UTC' });
    res.status(202).json({ id: job.id, status: job.status, message: 'CSV accepted and queued for processing.' });
  } catch (error) {
    if (storedPath) await unlink(storedPath).catch(() => {});
    logSafeError('csv_import_enqueue_failed', error, req.requestId);
    res.status(500).json({ message: 'CSV import could not be queued. Try again later.' });
  } finally {
    await removeTempFile(req.file);
    await releaseIngestionLease(req);
  }
}

export async function getCsvImport(req, res, next) {
  if (!/^[a-f\d]{24}$/i.test(req.params.id)) return res.status(404).json({ message: 'CSV import not found.' });
  try {
    const job = await CsvImport.findOne({ _id: req.params.id, user: req.user.id }).select('-filePath -mapping').lean();
    if (!job) return res.status(404).json({ message: 'CSV import not found.' });
    res.json({ id: String(job._id), originalName: job.originalName, status: job.status, result: job.result, error: job.lastError, createdAt: job.createdAt, updatedAt: job.updatedAt });
  } catch (error) { next(error); }
}

export async function listCsvImports(req, res, next) {
  try {
    const page = Math.max(1, Math.min(100000, Number.parseInt(req.query.page, 10) || 1));
    const limit = Math.max(1, Math.min(20, Number.parseInt(req.query.limit, 10) || 10));
    const jobs = await CsvImport.find({ user: req.user.id }).select('-filePath -mapping').sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean();
    res.json({ items: jobs.map((job) => ({ id: String(job._id), originalName: job.originalName, status: job.status, result: job.result, error: job.lastError, createdAt: job.createdAt, updatedAt: job.updatedAt })) });
  } catch (error) { next(error); }
}

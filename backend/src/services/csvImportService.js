import mongoose from 'mongoose';
import { CsvImportInputError } from '../utils/csvImportErrors.js';
import Expense from '../models/Expense.js';
import Income from '../models/Income.js';
import { MAX_CSV_DATA_ROWS, parseCsvRows } from './csvParser.js';
import { parseCsvAmount, parseCsvDate } from './csvNormalization.js';
import { normalizeMerchant } from './merchantNormalizer.js';
import { categoryKey, listCategoryNames } from './categoryService.js';
import { normalizeFinancialRecord } from './financialIngestion.js';
import { classifyTransactionCategory } from './categoryClassifier.js';
import { findLikelyTransactions, isLikelyTransactionMatch } from './duplicateDetection.js';
import { isRetryableCsvError } from './csvRetry.js';
import { classifyCsvFingerprint } from '../utils/csvImportOutcome.js';
import { parseCalendarDateBound, resolveTimeZone } from '../utils/utcDateRanges.js';

const BATCH_SIZE = 200;
const INCOME_SOURCES = new Set(['Salary', 'Freelance', 'Scholarship', 'Interest', 'Cash', 'Other']);

function cell(row, index) {
  return Number.isInteger(index) && index >= 0 ? String(row[index] ?? '').trim() : '';
}

function validateMapping(mapping, headerCount) {
  if (!mapping || typeof mapping !== 'object') return 'Column mapping is required.';
  for (const key of ['dateIndex', 'descriptionIndex']) {
    if (!Number.isInteger(mapping[key]) || mapping[key] < 0 || mapping[key] >= headerCount) return `Choose a valid ${key === 'dateIndex' ? 'date' : 'description'} column.`;
  }
  const usesDebitCredit = Number.isInteger(mapping.debitIndex) || Number.isInteger(mapping.creditIndex);
  if (usesDebitCredit) {
    for (const key of ['debitIndex', 'creditIndex']) if (mapping[key] !== null && mapping[key] !== undefined && (!Number.isInteger(mapping[key]) || mapping[key] < 0 || mapping[key] >= headerCount)) return 'Choose valid debit and credit columns.';
    if (!Number.isInteger(mapping.debitIndex) && !Number.isInteger(mapping.creditIndex)) return 'Choose at least one debit or credit column.';
  } else if (!Number.isInteger(mapping.amountIndex) || mapping.amountIndex < 0 || mapping.amountIndex >= headerCount) return 'Choose an amount column, or map debit and credit columns.';
  if (!['DMY', 'MDY', 'YMD', 'AUTO'].includes(mapping.dateFormat || 'DMY')) return 'Choose a supported date format.';
  if (!['AUTO', 'DECIMAL_DOT', 'DECIMAL_COMMA'].includes(mapping.amountFormat || 'AUTO')) return 'Choose a supported amount format.';
  if (!['DEBIT', 'CREDIT'].includes(mapping.positiveDirection || 'DEBIT')) return 'Choose how positive amounts should be treated.';
  for (const key of ['categoryIndex', 'referenceIndex', 'incomeSourceIndex']) {
    if (mapping[key] !== undefined && mapping[key] !== null && (!Number.isInteger(mapping[key]) || mapping[key] < 0 || mapping[key] >= headerCount)) return `Choose a valid ${key} column.`;
  }
  return null;
}

function normalizeRow(row, mapping, userId, currency, timeZone) {
  const parsedDate = parseCsvDate(cell(row, mapping.dateIndex), mapping.dateFormat || 'DMY');
  if (!parsedDate) return { error: 'Date is missing or not in the selected format.' };
  const date = parseCalendarDateBound(parsedDate.toISOString().slice(0, 10), 'start', timeZone);
  const description = cell(row, mapping.descriptionIndex);
  if (!description) return { error: 'Description is missing.' };
  if (description.length > 500) return { error: 'Description exceeds 500 characters.' };
  let amount;
  let direction;
  if (Number.isInteger(mapping.debitIndex) || Number.isInteger(mapping.creditIndex)) {
    const debitText = Number.isInteger(mapping.debitIndex) ? cell(row, mapping.debitIndex) : '';
    const creditText = Number.isInteger(mapping.creditIndex) ? cell(row, mapping.creditIndex) : '';
    const debit = debitText ? parseCsvAmount(debitText, mapping.amountFormat || 'AUTO') : 0;
    const credit = creditText ? parseCsvAmount(creditText, mapping.amountFormat || 'AUTO') : 0;
    if (debitText && debit === null) return { error: 'Debit amount is invalid or ambiguous for the selected number format.' };
    if (creditText && credit === null) return { error: 'Credit amount is invalid or ambiguous for the selected number format.' };
    const debitValue = Math.abs(debit || 0);
    const creditValue = Math.abs(credit || 0);
    if (debitValue > 0 && creditValue > 0) return { error: 'Both debit and credit have amounts in the same row.' };
    if (debitValue === 0 && creditValue === 0) return { error: 'Debit and credit amounts are both empty or zero.' };
    direction = debitValue > 0 ? 'DEBIT' : 'CREDIT';
    amount = debitValue || creditValue;
  } else {
    const signedAmount = parseCsvAmount(cell(row, mapping.amountIndex), mapping.amountFormat || 'AUTO');
    if (signedAmount === null || signedAmount === 0) return { error: 'Amount is missing, invalid, ambiguous, or zero under the selected number format.' };
    direction = signedAmount < 0 ? (mapping.positiveDirection || 'DEBIT') === 'DEBIT' ? 'CREDIT' : 'DEBIT' : (mapping.positiveDirection || 'DEBIT');
    amount = Math.abs(signedAmount);
  }
  amount = Math.round(amount * 100) / 100;
  if (!Number.isFinite(amount) || amount <= 0 || amount > 100_000_000) return { error: 'Amount must be positive and no greater than 100,000,000.' };
  const reference = cell(row, mapping.referenceIndex);
  const providedCategory = cell(row, mapping.categoryIndex);
  if (reference.length > 160) return { error: 'Transaction reference exceeds 160 characters.' };
  if (providedCategory.length > 80) return { error: 'Category exceeds 80 characters.' };
  let normalized;
  try { normalized = normalizeFinancialRecord({ userId, source: 'CSV', direction, date, amount, currency, description, reference }); }
  catch (error) { return { error: error.message }; }
  if (normalized.merchant.length > 120) return { error: 'Merchant description is too long to normalize safely.' };
  const category = providedCategory || (direction === 'DEBIT' ? classifyTransactionCategory(description, normalized.merchant) : '');
  const record = { date: normalized.date, description: normalized.description, amount: normalized.amount, direction: normalized.direction, merchant: normalized.merchant, merchantKey: normalized.normalizedMerchant, reference: normalized.reference, category, currency: normalized.currency, fingerprint: normalized.fingerprint };
  if (direction === 'CREDIT') {
    const rawSource = cell(row, mapping.incomeSourceIndex);
    record.incomeSource = [...INCOME_SOURCES].find((source) => source.toLowerCase() === rawSource.toLowerCase()) || 'Other';
  }
  return { record };
}

async function existingFingerprints(Model, user, fingerprints) {
  if (!fingerprints.length) return new Map();
  const rows = await Model.find({ user, dedupFingerprint: { $in: fingerprints } }).select('dedupFingerprint needsReview +sourceImportId').lean();
  return new Map(rows.map((row) => [row.dedupFingerprint, { sourceImportId: row.sourceImportId ? String(row.sourceImportId) : null, needsReview: Boolean(row.needsReview) }]));
}

function recordFailedRow(counters, rowNumber, reason) {
  counters.failed += 1;
  if (counters.failedRows.length < 100) counters.failedRows.push({ row: rowNumber, reason });
}

async function isLikelySchemaValid(Model, document) {
  try {
    await new Model(document).validate();
    return null;
  } catch (validation) {
    if (validation?.name !== 'ValidationError') throw validation;
    return Object.values(validation.errors).map((error) => error.message).join(' ');
  }
}

async function insertBatch(batch, user, currency, importId, counters) {
  const debitRows = batch.filter((item) => item.record.direction === 'DEBIT');
  const creditRows = batch.filter((item) => item.record.direction === 'CREDIT');
  const [existingDebit, existingCredit, likelyDebit, likelyCredit] = await Promise.all([
    existingFingerprints(Expense, user, debitRows.map((item) => item.record.fingerprint)),
    existingFingerprints(Income, user, creditRows.map((item) => item.record.fingerprint)),
    findLikelyTransactions(Expense, user, debitRows.map((item) => item.record)),
    findLikelyTransactions(Income, user, creditRows.map((item) => item.record)),
  ]);
  const seen = { DEBIT: new Set(), CREDIT: new Set() };
  const withinBatch = { DEBIT: [], CREDIT: [] };
  for (const item of batch) {
    const { record } = item;
    const model = record.direction === 'DEBIT' ? Expense : Income;
    const known = record.direction === 'DEBIT' ? existingDebit : existingCredit;
    const existing = known.get(record.fingerprint);
    const outcome = classifyCsvFingerprint(record.fingerprint, existing, importId, seen[record.direction]);
    if (outcome === 'DUPLICATE') {
      counters.duplicates += 1;
      continue;
    }
    if (outcome === 'REPLAYED_CREATE') {
      counters.created += 1;
      if (existing.needsReview) counters.likelyDuplicates += 1;
      continue;
    }
    const candidates = record.direction === 'DEBIT' ? likelyDebit : likelyCredit;
    const candidateMatch = candidates.some((candidate) => isLikelyTransactionMatch(candidate, record))
      || withinBatch[record.direction].some((other) => isLikelyTransactionMatch({ normalizedMerchant: other.record.merchantKey, externalReference: other.record.reference, amount: other.record.amount, currency: other.record.currency, date: other.record.date }, record));
    withinBatch[record.direction].push(item);
    const common = {
      _id: new mongoose.Types.ObjectId(),
      user,
      title: record.description.slice(0, 120),
      amount: record.amount,
      currency,
      category: record.category,
      date: record.date,
      merchant: record.merchant,
      normalizedMerchant: record.merchantKey || normalizeMerchant(record.description).normalizedKey || '',
      externalReference: record.reference,
      dedupFingerprint: record.fingerprint,
      sourceImportId: importId,
      ingestionSource: 'CSV',
      needsReview: candidateMatch,
    };
    item.model = model;
    item.document = record.direction === 'DEBIT'
      ? { ...common, inputMode: 'CSV Import' }
      : { ...common, currency, source: record.incomeSource, notes: '' };
    item.likelyDuplicate = candidateMatch;
  }

  const operations = batch.filter((item) => item.document);
  const groups = [
    [Expense, operations.filter((item) => item.record.direction === 'DEBIT')],
    [Income, operations.filter((item) => item.record.direction === 'CREDIT')],
  ];
  for (const [Model, items] of groups) {
    if (!items.length) continue;
    const validItems = [];
    for (const item of items) {
      const validationMessage = await isLikelySchemaValid(Model, item.document);
      if (validationMessage) recordFailedRow(counters, item.rowNumber, validationMessage);
      else validItems.push(item);
    }
    if (!validItems.length) continue;
    try {
      const result = await Model.insertMany(validItems.map((item) => item.document), { ordered: false });
      counters.created += result.length;
      counters.likelyDuplicates += result.filter((_, index) => validItems[index].likelyDuplicate).length;
    } catch (error) {
      if (isRetryableCsvError(error)) throw error;
      const inserted = error.insertedDocs || [];
      const insertedIds = new Set(inserted.map((doc) => String(doc._id)));
      const errors = error.writeErrors || error.result?.getWriteErrors?.() || [];
      const errorByIndex = new Map(errors.map((writeError) => [writeError.index, writeError]));
      const reportedInsertCount = error.result?.insertedCount ?? error.result?.nInserted;
      let inferredInserted = 0;
      for (let index = 0; index < validItems.length; index += 1) {
        const item = validItems[index];
        const writeError = errorByIndex.get(index);
        const insertedSuccessfully = insertedIds.has(String(item.document._id)) || (errors.length > 0 && !writeError);
        if (insertedSuccessfully) {
          counters.created += 1;
          inferredInserted += 1;
          if (item.likelyDuplicate) counters.likelyDuplicates += 1;
        } else if (writeError?.code === 11000) {
          counters.duplicates += 1;
        } else {
          recordFailedRow(counters, item.rowNumber, writeError ? 'Database rejected this row.' : 'The database did not confirm this row was saved.');
        }
      }
      if (errors.length === 0 && Number.isFinite(reportedInsertCount) && reportedInsertCount > inferredInserted) {
        counters.created += reportedInsertCount - inferredInserted;
      }
    }
  }
}

export async function importCsv(filePath, userId, mapping, currency = 'INR', { importId, timeZone = 'UTC', assertOwnership = async () => {}, onProgress = async () => {} } = {}) {
  if (!mongoose.isValidObjectId(importId)) throw new Error('CSV import identity is invalid.');
  await assertOwnership();
  const categoryNames = await listCategoryNames(userId);
  const allowedCategories = new Map(categoryNames.map((name) => [categoryKey(name), name]));
  let preflightHeader = null;
  let preflightRows = 0;
  for await (const row of parseCsvRows(filePath)) {
    if (!preflightHeader) {
      preflightHeader = row;
      const mappingError = validateMapping(mapping, preflightHeader.length);
      if (mappingError) throw new CsvImportInputError(mappingError);
      continue;
    }
    preflightRows += 1;
    if (preflightRows > MAX_CSV_DATA_ROWS) throw new CsvImportInputError(`CSV exceeds the ${MAX_CSV_DATA_ROWS.toLocaleString()} row limit.`);
  }
  if (!preflightHeader) throw new CsvImportInputError('The uploaded file is empty.');

  let header = null;
  let rowNumber = 0;
  let totalRows = 0;
  const batch = [];
  const counters = { created: 0, duplicates: 0, likelyDuplicates: 0, failed: 0, failedRows: [] };
  const progressResult = () => ({
    totalRows,
    created: counters.created,
    imported: totalRows,
    duplicates: counters.duplicates,
    likelyDuplicates: counters.likelyDuplicates,
    failed: counters.failed,
    failedRows: counters.failedRows,
    failedRowsTruncated: counters.failed > counters.failedRows.length,
  });

  for await (const row of parseCsvRows(filePath)) {
    rowNumber += 1;
    if (!header) {
      header = row;
      const mappingError = validateMapping(mapping, header.length);
      if (mappingError) throw new CsvImportInputError(mappingError);
      continue;
    }
    totalRows += 1;
    if (totalRows > MAX_CSV_DATA_ROWS) throw new CsvImportInputError(`CSV exceeds the ${MAX_CSV_DATA_ROWS.toLocaleString()} row limit.`);
    if (row.length !== header.length) {
      recordFailedRow(counters, rowNumber, `Expected ${header.length} columns but found ${row.length}.`);
      continue;
    }
    const normalized = normalizeRow(row, mapping, String(userId), currency, resolveTimeZone(timeZone));
    if (normalized.error) {
      recordFailedRow(counters, rowNumber, normalized.error);
      continue;
    }
    if (normalized.record.category && !allowedCategories.has(categoryKey(normalized.record.category))) {
      recordFailedRow(counters, rowNumber, 'Category is not available to this account. Create the category first, or map the column as unmapped.');
      continue;
    }
    if (normalized.record.category) normalized.record.category = allowedCategories.get(categoryKey(normalized.record.category));
    batch.push({ rowNumber, record: normalized.record });
    if (batch.length >= BATCH_SIZE) {
      await assertOwnership();
      await insertBatch(batch.splice(0, batch.length), userId, currency, importId, counters);
      await onProgress(progressResult());
    }
  }
  if (!header) throw new CsvImportInputError('The uploaded file is empty.');
  await assertOwnership();
  await insertBatch(batch, userId, currency, importId, counters);
  const result = progressResult();
  await onProgress(result);
  return result;
}

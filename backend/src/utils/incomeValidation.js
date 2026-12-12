import { SUPPORTED_CURRENCIES } from './currencies.js';
import { parseCalendarDateBound } from './utcDateRanges.js';

export const INCOME_SOURCES = ['Salary', 'Freelance', 'Scholarship', 'Interest', 'Cash', 'Other'];

export const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function parsePositiveAmount(value) {
  const amount = Number(value);
  return Number.isFinite(amount) && amount > 0 && amount <= 100_000_000 ? amount : null;
}

export function validDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function parseIncomeCursor(encoded, isValidObjectId) {
  try {
    const cursor = JSON.parse(Buffer.from(String(encoded), 'base64url').toString('utf8'));
    const date = validDate(cursor.date);
    if (!date || !isValidObjectId(cursor.id)) return null;
    return { date, id: cursor.id };
  } catch {
    return null;
  }
}

export function validateIncomePayload(body, { partial = false, timeZone = 'UTC' } = {}) {
  const fields = {};
  if (!partial || body.title !== undefined) {
    if (typeof body.title !== 'string' || !body.title.trim() || body.title.trim().length > 120) return { error: 'Title is required and must be 120 characters or fewer.' };
    fields.title = body.title.trim();
  }
  if (!partial || body.amount !== undefined) {
    const amount = parsePositiveAmount(body.amount);
    if (amount === null) return { error: 'Amount must be a positive number no greater than 100,000,000.' };
    fields.amount = Math.round(amount * 100) / 100;
  }
  if (!partial || body.source !== undefined) {
    const source = body.source ?? 'Other';
    if (!INCOME_SOURCES.includes(source)) return { error: 'Choose a valid income source.' };
    fields.source = source;
  }
  if (!partial || body.date !== undefined) {
    const date = body.date === undefined ? new Date() : typeof body.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.date) ? parseCalendarDateBound(body.date, 'start', timeZone) : validDate(body.date);
    if (!date || Number.isNaN(date.getTime())) return { error: 'Enter a valid income date.' };
    fields.date = date;
  }
  if (body.category !== undefined) {
    if (typeof body.category !== 'string' || body.category.length > 80) return { error: 'Category must be 80 characters or fewer.' };
    fields.category = body.category.trim();
  }
  if (body.currency !== undefined) {
    if (typeof body.currency !== 'string' || !SUPPORTED_CURRENCIES.includes(body.currency.toUpperCase())) return { error: 'Choose a supported currency code.' };
    fields.currency = body.currency.toUpperCase();
  }
  if (body.notes !== undefined) {
    if (typeof body.notes !== 'string' || body.notes.length > 1000) return { error: 'Notes must be 1,000 characters or fewer.' };
    fields.notes = body.notes.trim();
  }
  return { fields };
}

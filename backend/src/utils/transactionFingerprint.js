import { createHash } from 'node:crypto';

export function makeTransactionFingerprint({ userId, date, amount, direction, currency, normalizedMerchant, reference = '' }) {
  const transactionDay = new Date(date).toISOString().slice(0, 10);
  const amountMinor = Math.round(Math.abs(Number(amount)) * 100);
  const normalizedReference = String(reference).toUpperCase().replace(/[^A-Z0-9]/g, '');
  const canonicalMerchant = String(normalizedMerchant || '').normalize('NFKC').trim().toLowerCase();
  const canonical = [userId, transactionDay, amountMinor, String(direction).toUpperCase(), String(currency || 'INR').toUpperCase(), canonicalMerchant, normalizedReference].join('|');
  return createHash('sha256').update(canonical).digest('hex');
}

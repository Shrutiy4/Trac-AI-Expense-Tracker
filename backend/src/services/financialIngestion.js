import { normalizeMerchant } from './merchantNormalizer.js';
import { makeTransactionFingerprint } from '../utils/transactionFingerprint.js';
import { SUPPORTED_CURRENCIES } from '../utils/currencies.js';
import { INGESTION_SOURCE_INPUT_MODES, INGESTION_SOURCE_SET } from '../constants/ingestionSources.js';

/**
 * Normalize one external or user-entered financial event before collection-specific
 * validation/persistence. Future AA/SMS adapters should map provider fields here;
 * this function does not imply those integrations are live.
 */
export function normalizeFinancialRecord({ userId, source, direction, date, amount, currency = 'INR', description, merchant = '', reference = '' }) {
  if (!INGESTION_SOURCE_SET.has(source)) throw new TypeError('Unsupported financial record source.');
  if (!['DEBIT', 'CREDIT'].includes(direction)) throw new TypeError('Direction must be DEBIT or CREDIT.');
  const transactionDate = date instanceof Date ? new Date(date) : new Date(date);
  if (!Number.isFinite(transactionDate.getTime())) throw new TypeError('Transaction date is invalid.');
  const numericAmount = Number(amount);
  const roundedAmount = Math.round(numericAmount * 100) / 100;
  if (!Number.isFinite(numericAmount) || roundedAmount <= 0 || roundedAmount > 100_000_000) throw new TypeError('Transaction amount is invalid.');
  const normalizedCurrency = String(currency || 'INR').toUpperCase();
  if (!SUPPORTED_CURRENCIES.includes(normalizedCurrency)) throw new TypeError('Currency is not supported by this application.');
  const rawDescription = String(description || '').trim();
  if (!rawDescription || rawDescription.length > 500) throw new TypeError('Transaction description is required and must be at most 500 characters.');
  const merchantResult = normalizeMerchant(merchant || rawDescription);
  const normalizedMerchant = merchantResult.normalizedKey || '';
  const normalizedReference = String(reference || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 160);
  return {
    userId: String(userId),
    source,
    inputMode: INGESTION_SOURCE_INPUT_MODES[source],
    direction,
    date: transactionDate,
    amount: roundedAmount,
    currency: normalizedCurrency,
    description: rawDescription,
    merchant: merchantResult.canonicalName || '',
    normalizedMerchant,
    reference: normalizedReference,
    fingerprint: makeTransactionFingerprint({
      userId: String(userId), date: transactionDate, amount: roundedAmount, direction,
      currency: normalizedCurrency, normalizedMerchant, reference: normalizedReference,
    }),
  };
}

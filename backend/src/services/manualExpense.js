import { normalizeFinancialRecord } from './financialIngestion.js';

export function prepareManualExpense(fields, userId, currency = 'INR') {
  const normalized = normalizeFinancialRecord({
    userId,
    source: 'MANUAL',
    direction: 'DEBIT',
    date: fields.date,
    amount: fields.amount,
    currency,
    description: fields.title,
    merchant: fields.merchant,
  });
  return {
    inputMode: normalized.inputMode,
    currency: normalized.currency,
    merchant: normalized.merchant || fields.merchant || '',
    normalizedMerchant: normalized.normalizedMerchant,
    dedupFingerprint: normalized.fingerprint,
  };
}

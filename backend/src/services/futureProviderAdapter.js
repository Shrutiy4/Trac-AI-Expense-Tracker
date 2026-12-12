import { normalizeFinancialRecord } from './financialIngestion.js';

const FUTURE_PROVIDER_SOURCES = new Set(['ACCOUNT_AGGREGATOR', 'SMS']);

/**
 * Defines the server-side seam for a future consented AA or SMS connector.
 * This factory does not connect to a provider, parse device messages, or expose
 * an HTTP endpoint. Provider-specific code supplies a mapper that returns the
 * fields required by the shared financial normalizer.
 */
export function createFutureProviderAdapter({ source, mapRecord }) {
  if (!FUTURE_PROVIDER_SOURCES.has(source)) throw new TypeError('Only future AA or SMS provider sources can use this adapter.');
  if (typeof mapRecord !== 'function') throw new TypeError('A provider record mapper is required.');

  return Object.freeze({
    source,
    normalize(providerRecord, { userId, currency = 'INR' } = {}) {
      if (!userId) throw new TypeError('The authenticated owner is required.');
      const mapped = mapRecord(providerRecord);
      if (!mapped || typeof mapped !== 'object' || Array.isArray(mapped)) throw new TypeError('The provider mapper must return a transaction field object.');
      // Owner and source are trusted application context, never provider fields.
      return normalizeFinancialRecord({ ...mapped, userId, source, currency: mapped.currency || currency });
    },
  });
}

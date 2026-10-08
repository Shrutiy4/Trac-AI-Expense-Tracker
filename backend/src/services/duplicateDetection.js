const MATCH_WINDOW_MS = 24 * 60 * 60 * 1000;

function minorUnits(value) {
  return Math.round(Math.abs(Number(value)) * 100);
}

function canonicalReference(value) {
  return String(value || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function isLikelyTransactionMatch(candidate, record) {
  const candidateReference = canonicalReference(candidate.externalReference || candidate.reference);
  const recordReference = canonicalReference(record.reference);
  const referenceMatches = candidateReference && recordReference && candidateReference === recordReference;
  if (candidateReference && recordReference && !referenceMatches) return false;
  const candidateMerchant = String(candidate.normalizedMerchant || '').trim().toLowerCase();
  const recordMerchant = String(record.merchantKey || record.normalizedMerchant || '').trim().toLowerCase();
  return String(candidate.currency || 'INR').toUpperCase() === String(record.currency || 'INR').toUpperCase()
    && minorUnits(candidate.amount) === minorUnits(record.amount)
    && Math.abs(new Date(candidate.date).getTime() - new Date(record.date).getTime()) <= MATCH_WINDOW_MS
    && (Boolean(referenceMatches) || Boolean(candidateMerchant && recordMerchant && candidateMerchant === recordMerchant));
}

/** Find same-owner, same-direction collection candidates; keep them for user review. */
export async function findLikelyTransactions(Model, user, records) {
  const matchable = records.filter((record) => record.merchantKey || record.normalizedMerchant || record.reference);
  if (!matchable.length) return [];
  const merchants = [...new Set(matchable.map((record) => record.merchantKey || record.normalizedMerchant).filter(Boolean))];
  const amounts = [...new Set(matchable.map((record) => Number(record.amount)))];
  const currencies = [...new Set(matchable.map((record) => String(record.currency || 'INR').toUpperCase()))];
  const references = [...new Set(matchable.map((record) => canonicalReference(record.reference)).filter(Boolean))];
  const min = new Date(Math.min(...matchable.map((record) => new Date(record.date).getTime())) - MATCH_WINDOW_MS);
  const max = new Date(Math.max(...matchable.map((record) => new Date(record.date).getTime())) + MATCH_WINDOW_MS);
  const identityMatches = [];
  if (merchants.length) identityMatches.push({ normalizedMerchant: { $in: merchants } });
  if (references.length) identityMatches.push({ externalReference: { $in: references } });
  const candidates = await Model.find({
    user,
    currency: { $in: currencies },
    amount: { $in: amounts },
    date: { $gte: min, $lte: max },
    $or: identityMatches,
  }).select('amount currency date normalizedMerchant externalReference ingestionSource dedupFingerprint').lean();
  return candidates;
}

export async function hasLikelyTransactionMatch(Model, user, record) {
  const candidates = await findLikelyTransactions(Model, user, [record]);
  return candidates.some((candidate) => isLikelyTransactionMatch(candidate, record));
}

export { canonicalReference };

export function classifyCsvFingerprint(fingerprint, existingRecord, importId, seenFingerprints) {
  if (seenFingerprints.has(fingerprint)) return 'DUPLICATE';
  seenFingerprints.add(fingerprint);
  if (!existingRecord) return 'NEW';
  return String(existingRecord.sourceImportId || '') === String(importId) ? 'REPLAYED_CREATE' : 'DUPLICATE';
}

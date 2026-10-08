// Source provenance supported by the normalized ingestion contract and storage
// schemas. ACCOUNT_AGGREGATOR and SMS are extension points only: no live adapters
// or routes exist for them in this application version.
export const INGESTION_SOURCES = Object.freeze([
  'MANUAL',
  'CSV',
  'RECEIPT',
  'ACCOUNT_AGGREGATOR',
  'SMS',
]);

export const INGESTION_SOURCE_SET = new Set(INGESTION_SOURCES);

// Legacy/UI-compatible labels are derived from the trusted source code. Future
// adapters can persist these labels without adding a client-selectable value.
export const INGESTION_SOURCE_INPUT_MODES = Object.freeze({
  MANUAL: 'Manual Entry',
  CSV: 'CSV Import',
  RECEIPT: 'Image Upload',
  ACCOUNT_AGGREGATOR: 'Account Aggregator',
  SMS: 'SMS Import',
});

export const INPUT_MODES = Object.freeze(Object.values(INGESTION_SOURCE_INPUT_MODES));

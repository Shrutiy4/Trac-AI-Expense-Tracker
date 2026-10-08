export function safeErrorRecord(event, error, requestId) {
  const record = {
    level: 'error',
    event,
    errorType: typeof error?.name === 'string' && /^[A-Za-z][A-Za-z0-9]{0,63}$/.test(error.name) ? error.name : 'Error',
  };
  if (typeof requestId === 'string' && /^[a-f\d-]{36}$/i.test(requestId)) record.requestId = requestId;
  if (typeof error?.code === 'number' && Number.isFinite(error.code)) record.errorCode = error.code;
  if (typeof error?.code === 'string' && /^[A-Z_]{1,40}$/.test(error.code)) record.errorCode = error.code;
  return record;
}

export function logSafeError(event, error, requestId) {
  console.error(JSON.stringify(safeErrorRecord(event, error, requestId)));
}

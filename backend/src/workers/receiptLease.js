export function staleReceiptSelector(now, staleLockMs) {
  return {
    status: 'PROCESSING',
    processingStartedAt: { $lt: new Date(now.getTime() - staleLockMs) },
  };
}

export function receiptLeaseSelector(receiptId, processingToken) {
  return { _id: receiptId, status: 'PROCESSING', processingToken };
}

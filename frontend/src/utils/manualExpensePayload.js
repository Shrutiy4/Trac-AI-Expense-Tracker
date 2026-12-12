/** Strip form-only controls and build the stable server payload used for idempotent retries. */
export function buildManualExpensePayload(form, { category, group }) {
  return {
    title: String(form.title || '').trim(),
    amount: Number(form.amount),
    date: form.date,
    merchant: String(form.merchant || '').trim() || undefined,
    paymentMethod: String(form.paymentMethod || '').trim() || undefined,
    notes: String(form.notes || '').trim() || undefined,
    category: String(category || '').trim() || undefined,
    group: group || null,
  };
}

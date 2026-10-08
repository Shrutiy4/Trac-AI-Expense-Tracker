export function validateExpensePayload(body, { partial = false } = {}) {
  const fields = {};
  if (!partial || body.title !== undefined) {
    if (typeof body.title !== 'string' || !body.title.trim() || body.title.trim().length > 120) return { error: 'Title is required and must be 120 characters or fewer.' };
    fields.title = body.title.trim();
  }
  if (!partial || body.amount !== undefined) {
    const amount = Number(body.amount);
    if (!Number.isFinite(amount) || amount <= 0 || amount > 100_000_000) return { error: 'Amount must be positive and no greater than 100,000,000.' };
    fields.amount = Math.round(amount * 100) / 100;
  }
  if (!partial || body.date !== undefined) {
    const date = body.date ? new Date(body.date) : new Date();
    if (Number.isNaN(date.getTime())) return { error: 'Enter a valid expense date.' };
    fields.date = date;
  }
  for (const [key, maximum] of [['merchant', 120], ['paymentMethod', 50], ['category', 80], ['group', 80]]) {
    if (body[key] !== undefined && body[key] !== null) {
      if (typeof body[key] !== 'string' || body[key].length > maximum) return { error: `${key} must be ${maximum} characters or fewer.` };
      fields[key] = body[key].trim();
    }
  }
  // Input mode and ingestion source are assigned by their trusted server-side
  // ingestion flow. Client-supplied provenance is ignored on create and edit.
  if (partial && Object.keys(fields).length === 0) return { error: 'Provide at least one supported expense field to update.' };
  return { fields };
}

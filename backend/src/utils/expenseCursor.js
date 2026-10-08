export function parseExpenseCursor(value) {
  try {
    const cursor = JSON.parse(Buffer.from(String(value), 'base64url').toString());
    const date = new Date(cursor?.date);
    if (!/^[a-f\d]{24}$/i.test(String(cursor?.id || '')) || !Number.isFinite(date.getTime())) return null;
    return { date, id: String(cursor.id) };
  } catch {
    return null;
  }
}

export function addExpenseCursor(filter, cursor) {
  const cursorCondition = {
    $or: [
      { date: { $lt: cursor.date } },
      { date: cursor.date, _id: { $lt: cursor.id } },
    ],
  };
  filter.$and = [...(filter.$and || []), cursorCondition];
  return filter;
}

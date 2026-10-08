const DAY_MS = 24 * 60 * 60 * 1000;

export function parseCalendarDateBound(value, edge = 'start') {
  if (typeof value !== 'string' || !value.trim()) return null;
  const text = value.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    const [year, month, day] = text.split('-').map(Number);
    const timestamp = Date.UTC(year, month - 1, day);
    const date = new Date(timestamp);
    if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
    return edge === 'end' ? new Date(timestamp + DAY_MS - 1) : date;
  }
  const date = new Date(text);
  return Number.isFinite(date.getTime()) ? date : null;
}

export function utcMonthBounds(year, monthNumber) {
  const start = new Date(Date.UTC(year, monthNumber - 1, 1));
  const endExclusive = new Date(Date.UTC(year, monthNumber, 1));
  return { start, endExclusive };
}

export function utcYearBounds(year) {
  return { start: new Date(Date.UTC(year, 0, 1)), endExclusive: new Date(Date.UTC(year + 1, 0, 1)) };
}

export function utcDashboardPeriods(now = new Date()) {
  const startOfDay = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const startOfWeek = new Date(startOfDay);
  startOfWeek.setUTCDate(startOfWeek.getUTCDate() - startOfWeek.getUTCDay());
  const startOfMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  return {
    startOfDay,
    endOfDay: new Date(startOfDay.getTime() + DAY_MS - 1),
    startOfWeek,
    endOfWeek: new Date(startOfWeek.getTime() + 7 * DAY_MS - 1),
    startOfMonth,
    endOfMonth: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1) - 1),
  };
}

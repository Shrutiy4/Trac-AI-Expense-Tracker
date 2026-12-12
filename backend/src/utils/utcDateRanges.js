const DAY_MS = 24 * 60 * 60 * 1000;
export const DEFAULT_TIME_ZONE = 'UTC';

export function isValidTimeZone(value) {
  if (typeof value !== 'string' || value.length > 80) return false;
  try { new Intl.DateTimeFormat('en-US', { timeZone: value }).format(0); return true; }
  catch { return false; }
}

export function resolveTimeZone(value) {
  return isValidTimeZone(value) ? value : DEFAULT_TIME_ZONE;
}

function calendarParts(date, timeZone) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: resolveTimeZone(timeZone), year: 'numeric', month: 'numeric', day: 'numeric',
    hour: 'numeric', minute: 'numeric', second: 'numeric', hourCycle: 'h23',
  }).formatToParts(date);
  return Object.fromEntries(parts.filter(({ type }) => type !== 'literal').map(({ type, value }) => [type, Number(value)]));
}

export function zonedDateTimeToUtc({ year, month, day, hour = 0, minute = 0, second = 0, millisecond = 0 }, timeZone = DEFAULT_TIME_ZONE) {
  const zone = resolveTimeZone(timeZone);
  const target = Date.UTC(year, month - 1, day, hour, minute, second, millisecond);
  let result = target;
  // Reconcile the desired wall-clock fields with the IANA zone offset. Repeating
  // handles DST changes without assuming every day is exactly 24 hours.
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const parts = calendarParts(new Date(result), zone);
    const represented = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second, millisecond);
    const correction = represented - target;
    if (correction === 0) break;
    result -= correction;
  }
  return new Date(result);
}

export function calendarDateParts(date = new Date(), timeZone = DEFAULT_TIME_ZONE) {
  const parts = calendarParts(date, timeZone);
  return { year: parts.year, month: parts.month, day: parts.day };
}

function validCalendarDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [year, month, day] = value.split('-').map(Number);
  const check = new Date(Date.UTC(year, month - 1, day));
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) return null;
  return { year, month, day };
}

export function parseCalendarDateBound(value, edge = 'start', timeZone = DEFAULT_TIME_ZONE) {
  if (typeof value !== 'string' || !value.trim()) return null;
  const text = value.trim();
  const parts = validCalendarDate(text);
  if (/^\d{4}-\d{2}-\d{2}$/.test(text) && !parts) return null;
  if (parts) {
    const start = zonedDateTimeToUtc(parts, timeZone);
    if (edge !== 'end') return start;
    const next = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + 1));
    return new Date(zonedDateTimeToUtc({ year: next.getUTCFullYear(), month: next.getUTCMonth() + 1, day: next.getUTCDate() }, timeZone).getTime() - 1);
  }
  const date = new Date(text);
  return Number.isFinite(date.getTime()) ? date : null;
}

export function utcMonthBounds(year, monthNumber, timeZone = DEFAULT_TIME_ZONE) {
  const start = zonedDateTimeToUtc({ year, month: monthNumber, day: 1 }, timeZone);
  const endExclusive = zonedDateTimeToUtc({ year: monthNumber === 12 ? year + 1 : year, month: monthNumber === 12 ? 1 : monthNumber + 1, day: 1 }, timeZone);
  return { start, endExclusive };
}

export function utcYearBounds(year, timeZone = DEFAULT_TIME_ZONE) {
  return {
    start: zonedDateTimeToUtc({ year, month: 1, day: 1 }, timeZone),
    endExclusive: zonedDateTimeToUtc({ year: year + 1, month: 1, day: 1 }, timeZone),
  };
}

export function utcDashboardPeriods(now = new Date(), timeZone = DEFAULT_TIME_ZONE) {
  const { year, month, day } = calendarDateParts(now, timeZone);
  const localNoon = new Date(Date.UTC(year, month - 1, day, 12));
  const sundayOffset = localNoon.getUTCDay();
  const weekStart = new Date(Date.UTC(year, month - 1, day - sundayOffset));
  const nextWeek = new Date(Date.UTC(weekStart.getUTCFullYear(), weekStart.getUTCMonth(), weekStart.getUTCDate() + 7));
  const nextDay = new Date(Date.UTC(year, month - 1, day + 1));
  const { start: startOfMonth } = utcMonthBounds(year, month, timeZone);
  const nextMonth = utcMonthBounds(month === 12 ? year + 1 : year, month === 12 ? 1 : month + 1, timeZone).start;
  const startOfWeek = zonedDateTimeToUtc({ year: weekStart.getUTCFullYear(), month: weekStart.getUTCMonth() + 1, day: weekStart.getUTCDate() }, timeZone);
  return {
    startOfDay: zonedDateTimeToUtc({ year, month, day }, timeZone),
    endOfDay: new Date(zonedDateTimeToUtc({ year: nextDay.getUTCFullYear(), month: nextDay.getUTCMonth() + 1, day: nextDay.getUTCDate() }, timeZone).getTime() - 1),
    startOfWeek,
    endOfWeek: new Date(zonedDateTimeToUtc({ year: nextWeek.getUTCFullYear(), month: nextWeek.getUTCMonth() + 1, day: nextWeek.getUTCDate() }, timeZone).getTime() - 1),
    startOfMonth,
    endOfMonth: new Date(nextMonth.getTime() - 1),
  };
}

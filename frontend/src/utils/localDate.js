export function getPreferredTimeZone() {
  try {
    const saved = globalThis.localStorage?.getItem('timeZone');
    if (saved && Intl.DateTimeFormat('en-US', { timeZone: saved })) return saved;
  } catch { /* Invalid or unavailable browser preference falls back to the device. */ }
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; }
  catch { return 'UTC'; }
}

function dateParts(date, timeZone = getPreferredTimeZone()) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date);
  return Object.fromEntries(parts.filter(({ type }) => type !== 'literal').map(({ type, value }) => [type, Number(value)]));
}

export function formatInPreferredTimeZone(value, options = {}) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-IN', { ...options, timeZone: getPreferredTimeZone() }).format(date);
}

export function getCurrentCalendarYear(now = new Date()) {
  return dateParts(now).year;
}

export function formatLocalDateInput(date = new Date()) {
  if (!(date instanceof Date) && typeof date?.getFullYear === 'function') {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  }
  const parts = dateParts(date);
  return `${parts.year}-${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}`;
}

export function addCalendarDays(dateKey, days) {
  const [year, month, day] = String(dateKey).split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;
}

export function calendarWeekStart(dateKey) {
  const [year, month, day] = String(dateKey).split('-').map(Number);
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return addCalendarDays(dateKey, -((weekday + 6) % 7));
}

export function formatReceiptDateInput(value) {
  if (!value) return '';
  // OCR providers commonly return YYYY-MM-DD. That value is a calendar date,
  // so parsing it as UTC and converting to a preferred zone can change the day.
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}(?:$|T)/.test(value)) return value.slice(0, 10);
  const parsed = value instanceof Date ? value : new Date(value);
  return Number.isNaN(parsed.getTime()) ? '' : formatLocalDateInput(parsed);
}

// Stored transaction timestamps represent a day in the reporting timezone.
// Preserve calendar-only values as supplied by date inputs or OCR.
export function formatTransactionDateInput(value) {
  if (!value) return '';
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const parsed = value instanceof Date ? value : new Date(value);
  return Number.isNaN(parsed.getTime()) ? '' : formatLocalDateInput(parsed);
}

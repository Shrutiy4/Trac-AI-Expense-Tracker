import { addCalendarDays, calendarWeekStart, formatLocalDateInput } from './localDate.js';

/** Return inclusive calendar-date filters in the user's reporting timezone. */
export function transactionDateRange(period, customFrom, customTo, now = new Date()) {
  if (period === 'custom') return { from: customFrom || undefined, to: customTo || undefined };

  const today = formatLocalDateInput(now);
  if (period === 'today') return { from: today, to: today };
  if (period === 'yesterday') {
    const yesterday = addCalendarDays(today, -1);
    return { from: yesterday, to: yesterday };
  }
  if (period === 'this-week' || period === 'last-week') {
    const start = addCalendarDays(calendarWeekStart(today), period === 'last-week' ? -7 : 0);
    return { from: start, to: addCalendarDays(start, 6) };
  }
  if (period === 'this-month' || period === 'last-month') {
    const [year, month] = today.split('-').map(Number);
    const monthOffset = period === 'last-month' ? 1 : 0;
    const start = new Date(Date.UTC(year, month - 1 - monthOffset, 1));
    const end = new Date(Date.UTC(year, month - monthOffset, 0));
    const key = (date) => `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;
    return { from: key(start), to: key(end) };
  }
  throw new RangeError(`Unsupported transaction date period: ${period}`);
}

export function dateBoundsIssue(from, to, { requireBound = false } = {}) {
  if (requireBound && !from && !to) return 'Choose a from date, a to date, or both to apply a custom range.';
  if (from && to && from > to) return 'From date must be on or before the to date.';
  return '';
}

export function transactionDateRangeIssue(period, range) {
  return period === 'custom' ? dateBoundsIssue(range.from, range.to, { requireBound: true }) : '';
}

import { addCalendarDays, calendarWeekStart, formatInPreferredTimeZone, formatLocalDateInput } from './localDate.js';

const calendarLabel = (dateKey, options) => {
  const [year, month, day] = dateKey.split('-').map(Number);
  return new Intl.DateTimeFormat('en-IN', { ...options, timeZone: 'UTC' }).format(new Date(Date.UTC(year, month - 1, day)));
};

/** Build a transaction section heading from calendar dates in the saved reporting timezone. */
export function transactionGroupLabel(value, grouping, now = new Date()) {
  if (grouping === 'month') return formatInPreferredTimeZone(value, { month: 'long', year: 'numeric' });
  const key = formatLocalDateInput(new Date(value));
  if (grouping === 'week') {
    const start = calendarWeekStart(key);
    const end = addCalendarDays(start, 6);
    return `${calendarLabel(start, { day: 'numeric', month: 'short' })} – ${calendarLabel(end, { day: 'numeric', month: 'short' })}`;
  }
  const today = formatLocalDateInput(now);
  if (key === today) return 'Today';
  if (key === addCalendarDays(today, -1)) return 'Yesterday';
  return formatInPreferredTimeZone(value, { weekday: 'long', day: 'numeric', month: 'long' });
}

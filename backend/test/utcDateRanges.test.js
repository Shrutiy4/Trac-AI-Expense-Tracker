import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCalendarDateBound, utcDashboardPeriods, utcMonthBounds, utcYearBounds } from '../src/utils/utcDateRanges.js';

test('date-only filters use strict UTC calendar-day boundaries', () => {
  assert.equal(parseCalendarDateBound('2024-02-29').toISOString(), '2024-02-29T00:00:00.000Z');
  assert.equal(parseCalendarDateBound('2024-02-29', 'end').toISOString(), '2024-02-29T23:59:59.999Z');
  assert.equal(parseCalendarDateBound('2025-02-29'), null);
  assert.equal(parseCalendarDateBound('not-a-date'), null);
});

test('month and year windows are half-open UTC ranges', () => {
  const february = utcMonthBounds(2024, 2);
  assert.equal(february.start.toISOString(), '2024-02-01T00:00:00.000Z');
  assert.equal(february.endExclusive.toISOString(), '2024-03-01T00:00:00.000Z');
  const year = utcYearBounds(2025);
  assert.equal(year.start.toISOString(), '2025-01-01T00:00:00.000Z');
  assert.equal(year.endExclusive.toISOString(), '2026-01-01T00:00:00.000Z');
});

test('dashboard day, Sunday week, and month share one UTC calendar', () => {
  const periods = utcDashboardPeriods(new Date('2026-06-03T18:30:00.000Z'));
  assert.equal(periods.startOfDay.toISOString(), '2026-06-03T00:00:00.000Z');
  assert.equal(periods.startOfWeek.toISOString(), '2026-05-31T00:00:00.000Z');
  assert.equal(periods.startOfMonth.toISOString(), '2026-06-01T00:00:00.000Z');
  assert.equal(periods.endOfMonth.toISOString(), '2026-06-30T23:59:59.999Z');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { isValidTimeZone, parseCalendarDateBound, resolveTimeZone, utcDashboardPeriods, utcMonthBounds, utcYearBounds } from '../src/utils/utcDateRanges.js';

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

test('calendar date boundaries follow the supplied IANA timezone and account for daylight saving', () => {
  assert.equal(parseCalendarDateBound('2026-10-09', 'start', 'Asia/Kolkata').toISOString(), '2026-10-08T18:30:00.000Z');
  assert.equal(parseCalendarDateBound('2026-10-09', 'end', 'Asia/Kolkata').toISOString(), '2026-10-09T18:29:59.999Z');
  const march = utcMonthBounds(2026, 3, 'America/New_York');
  const april = utcMonthBounds(2026, 4, 'America/New_York');
  assert.equal(march.start.toISOString(), '2026-03-01T05:00:00.000Z');
  assert.equal(april.start.toISOString(), '2026-04-01T04:00:00.000Z');
  assert.equal((april.start - march.start) / 3_600_000, 743, 'the month is one hour shorter after the DST transition');
});

test('dashboard period chooses the client calendar day and invalid zones fall back safely', () => {
  const periods = utcDashboardPeriods(new Date('2026-10-08T19:00:00.000Z'), 'Asia/Kolkata');
  assert.equal(periods.startOfDay.toISOString(), '2026-10-08T18:30:00.000Z');
  assert.equal(periods.startOfMonth.toISOString(), '2026-09-30T18:30:00.000Z');
  assert.equal(isValidTimeZone('Pacific/Auckland'), true);
  assert.equal(isValidTimeZone('not/a-zone'), false);
  assert.equal(resolveTimeZone('not/a-zone'), 'UTC');
});

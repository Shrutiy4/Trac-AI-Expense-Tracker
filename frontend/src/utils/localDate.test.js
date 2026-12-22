import test from 'node:test';
import assert from 'node:assert/strict';
import { addCalendarDays, calendarWeekStart, formatInPreferredTimeZone, formatLocalDateInput, formatReceiptDateInput, formatTransactionDateInput, getCurrentCalendarYear } from './localDate.js';

test('date input formatting uses the local calendar day, not the UTC day', () => {
  const localMidnightAfterUtcDateChange = {
    getFullYear: () => 2026,
    getMonth: () => 9,
    getDate: () => 8,
  };
  assert.equal(formatLocalDateInput(localMidnightAfterUtcDateChange), '2026-10-08');
});

test('receipt date-only values stay on the OCR calendar day', () => {
  assert.equal(formatReceiptDateInput('2026-10-09'), '2026-10-09');
  assert.equal(formatReceiptDateInput('2026-10-09T00:00:00.000Z'), '2026-10-09');
  assert.equal(formatReceiptDateInput('not-a-date'), '');
});

test('editing a stored transaction preserves the reporting calendar day', () => {
  const previous = globalThis.localStorage;
  globalThis.localStorage = { getItem: (key) => key === 'timeZone' ? 'Asia/Kolkata' : null };
  try {
    assert.equal(formatTransactionDateInput('2026-12-19T18:30:00.000Z'), '2026-12-20');
    assert.equal(formatTransactionDateInput('2026-12-20'), '2026-12-20');
    assert.equal(formatTransactionDateInput('invalid'), '');
  } finally {
    if (previous === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = previous;
  }
});

test('saved reporting timezone controls date inputs and calendar ranges', () => {
  const previous = globalThis.localStorage;
  globalThis.localStorage = { getItem: (key) => key === 'timeZone' ? 'Asia/Kolkata' : null };
  try {
    assert.equal(formatLocalDateInput(new Date('2026-10-08T18:30:00.000Z')), '2026-10-09');
    assert.equal(getCurrentCalendarYear(new Date('2026-12-31T19:00:00.000Z')), 2027);
    assert.equal(calendarWeekStart('2026-10-09'), '2026-10-05');
    assert.equal(addCalendarDays('2026-10-09', -1), '2026-10-08');
  } finally {
    if (previous === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = previous;
  }
});

test('transaction display date and time use the saved reporting timezone', () => {
  const previous = globalThis.localStorage;
  globalThis.localStorage = { getItem: (key) => key === 'timeZone' ? 'Asia/Kolkata' : null };
  try {
    const formatted = formatInPreferredTimeZone('2026-10-09T06:30:00.000Z', {
      day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit',
    });
    assert.match(formatted, /9 Oct 2026/);
    assert.match(formatted, /12:00/);
  } finally {
    if (previous === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = previous;
  }
});

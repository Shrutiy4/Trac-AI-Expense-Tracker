import test from 'node:test';
import assert from 'node:assert/strict';
import { formatLocalDateInput } from './localDate.js';

test('date input formatting uses the local calendar day, not the UTC day', () => {
  const localMidnightAfterUtcDateChange = {
    getFullYear: () => 2026,
    getMonth: () => 9,
    getDate: () => 8,
  };
  assert.equal(formatLocalDateInput(localMidnightAfterUtcDateChange), '2026-10-08');
});

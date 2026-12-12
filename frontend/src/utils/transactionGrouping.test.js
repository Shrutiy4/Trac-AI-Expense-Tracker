import test from 'node:test';
import assert from 'node:assert/strict';
import { transactionGroupLabel } from './transactionGrouping.js';

function withTimeZone(timeZone, callback) {
  const previous = globalThis.localStorage;
  globalThis.localStorage = { getItem: (key) => key === 'timeZone' ? timeZone : null };
  try { callback(); }
  finally {
    if (previous === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = previous;
  }
}

test('day groups use the saved timezone across a UTC date boundary', () => {
  withTimeZone('America/Los_Angeles', () => {
    const now = new Date('2026-10-09T12:00:00.000Z'); // 5 AM on October 9 in Los Angeles.
    assert.equal(transactionGroupLabel('2026-10-09T01:00:00.000Z', 'day', now), 'Yesterday');
    assert.equal(transactionGroupLabel('2026-10-09T18:00:00.000Z', 'day', now), 'Today');
  });
});

test('week and month groups use the saved calendar timezone', () => {
  withTimeZone('America/Los_Angeles', () => {
    assert.equal(transactionGroupLabel('2026-10-05T02:00:00.000Z', 'week'), '28 Sept – 4 Oct');
    assert.equal(transactionGroupLabel('2026-11-01T01:00:00.000Z', 'month'), 'October 2026');
  });
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { dateBoundsIssue, transactionDateRange, transactionDateRangeIssue } from './transactionDateRange.js';

test('transaction presets produce inclusive local calendar dates', () => {
  const previous = globalThis.localStorage;
  globalThis.localStorage = { getItem: (key) => key === 'timeZone' ? 'Asia/Kolkata' : null };
  try {
    const now = new Date('2026-10-08T18:30:00.000Z'); // Oct 9 in Kolkata
    assert.deepEqual(transactionDateRange('today', '', '', now), { from: '2026-10-09', to: '2026-10-09' });
    assert.deepEqual(transactionDateRange('yesterday', '', '', now), { from: '2026-10-08', to: '2026-10-08' });
    assert.deepEqual(transactionDateRange('this-week', '', '', now), { from: '2026-10-05', to: '2026-10-11' });
    assert.deepEqual(transactionDateRange('last-week', '', '', now), { from: '2026-09-28', to: '2026-10-04' });
    assert.deepEqual(transactionDateRange('this-month', '', '', now), { from: '2026-10-01', to: '2026-10-31' });
    assert.deepEqual(transactionDateRange('last-month', '', '', now), { from: '2026-09-01', to: '2026-09-30' });
  } finally {
    if (previous === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = previous;
  }
});

test('custom filters omit empty boundaries and unknown presets fail explicitly', () => {
  assert.deepEqual(transactionDateRange('custom', '2026-01-03', ''), { from: '2026-01-03', to: undefined });
  assert.throws(() => transactionDateRange('quarter', '', '', new Date()), RangeError);
});

test('custom ranges require at least one date and reject inverted bounds before requests', () => {
  assert.match(transactionDateRangeIssue('custom', transactionDateRange('custom', '', '')), /Choose a from date/);
  assert.match(transactionDateRangeIssue('custom', transactionDateRange('custom', '2026-10-10', '2026-10-09')), /on or before/);
  assert.equal(transactionDateRangeIssue('custom', transactionDateRange('custom', '2026-10-09', '')), '');
  assert.equal(transactionDateRangeIssue('this-month', { from: undefined, to: undefined }), '');
});

test('shared date-bound validation permits optional dates but rejects reversed bounds', () => {
  assert.equal(dateBoundsIssue('', ''), '');
  assert.match(dateBoundsIssue('2026-10-10', '2026-10-09'), /on or before/);
  assert.equal(dateBoundsIssue('2026-10-09', ''), '');
});

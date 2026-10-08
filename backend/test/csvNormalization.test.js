import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCsvAmount, parseCsvDate } from '../src/services/csvNormalization.js';

test('CSV amount parsing handles currency symbols, separators, parentheses, and trailing minus', () => {
  assert.equal(parseCsvAmount('₹ 1,250.50'), 1250.5);
  assert.equal(parseCsvAmount('(450.00)'), -450);
  assert.equal(parseCsvAmount('200.00-'), -200);
  assert.equal(parseCsvAmount('1,000 CR'), 1000);
  assert.equal(parseCsvAmount('not money'), null);
});

test('CSV date parsing handles ISO, DMY, MDY, YMD, and rejects invalid dates', () => {
  assert.equal(parseCsvDate('2026-10-05').toISOString(), '2026-10-05T00:00:00.000Z');
  assert.equal(parseCsvDate('05/10/2026', 'DMY').toISOString(), '2026-10-05T00:00:00.000Z');
  assert.equal(parseCsvDate('10/05/2026', 'MDY').toISOString(), '2026-10-05T00:00:00.000Z');
  assert.equal(parseCsvDate('2026/10/05', 'YMD').toISOString(), '2026-10-05T00:00:00.000Z');
  assert.equal(parseCsvDate('05-Oct-2026').toISOString(), '2026-10-05T00:00:00.000Z');
  assert.equal(parseCsvDate('Oct 05, 2026').toISOString(), '2026-10-05T00:00:00.000Z');
  assert.equal(parseCsvDate('31/02/2026'), null);
});

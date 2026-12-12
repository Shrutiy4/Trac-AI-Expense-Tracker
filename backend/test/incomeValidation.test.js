import test from 'node:test';
import assert from 'node:assert/strict';
import { escapeRegex, parseIncomeCursor, parsePositiveAmount, validateIncomePayload } from '../src/utils/incomeValidation.js';

test('income amount accepts positive values and rounds to cents', () => {
  assert.equal(parsePositiveAmount('24.567'), 24.567);
  assert.equal(validateIncomePayload({ title: '  Salary  ', amount: '24.567', source: 'Salary' }).fields.amount, 24.57);
});

test('income amount rejects zero, negative, non-finite, and oversized input', () => {
  for (const amount of [0, -1, 'NaN', Infinity, 100_000_001]) assert.equal(parsePositiveAmount(amount), null);
});

test('income payload trims text, applies source default, and rejects unsupported sources', () => {
  const result = validateIncomePayload({ title: ' Scholarship ', amount: 10, category: '  Study  ' });
  assert.equal(result.fields.title, 'Scholarship');
  assert.equal(result.fields.category, 'Study');
  assert.equal(result.fields.source, 'Other');
  assert.match(validateIncomePayload({ title: 'x', amount: 1, source: 'Investment' }).error, /valid income source/);
  assert.equal(validateIncomePayload({ title: 'x', amount: 1, currency: 'USD' }).fields.currency, 'USD');
  assert.match(validateIncomePayload({ title: 'x', amount: 1, currency: 'ZZZ' }).error, /supported currency/);
});

test('date-only manual income uses the authenticated client calendar timezone', () => {
  const result = validateIncomePayload({ title: 'Salary', amount: 1000, date: '2026-10-09' }, { timeZone: 'Asia/Kolkata' });
  assert.equal(result.fields.date.toISOString(), '2026-10-08T18:30:00.000Z');
  assert.match(validateIncomePayload({ title: 'Salary', amount: 1000, date: '2026-02-30' }, { timeZone: 'Asia/Kolkata' }).error, /valid income date/);
});

test('partial updates validate only supplied fields and cannot be empty', () => {
  assert.deepEqual(validateIncomePayload({ notes: '  note ' }, { partial: true }).fields, { notes: 'note' });
  assert.deepEqual(validateIncomePayload({}, { partial: true }).fields, {});
});

test('search text is escaped before creating a regular expression', () => {
  const literal = new RegExp(escapeRegex('.*[bank]'), 'i');
  assert.equal(literal.test('.*[bank]'), true);
  assert.equal(literal.test('any bank'), false);
});

test('cursor parsing accepts a valid date/id tuple and rejects malformed cursors', () => {
  const validId = '507f1f77bcf86cd799439011';
  const encoded = Buffer.from(JSON.stringify({ date: '2025-10-01T00:00:00.000Z', id: validId })).toString('base64url');
  const parsed = parseIncomeCursor(encoded, (id) => id === validId);
  assert.equal(parsed.id, validId);
  assert.equal(parsed.date.toISOString(), '2025-10-01T00:00:00.000Z');
  assert.equal(parseIncomeCursor('not-base64-json', () => true), null);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { addExpenseCursor, parseExpenseCursor } from '../src/utils/expenseCursor.js';

const id = '0123456789abcdef01234567';
const encoded = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');

test('expense cursor parser accepts a valid date and ObjectId tuple', () => {
  const cursor = parseExpenseCursor(encoded({ date: '2026-04-03T00:00:00.000Z', id }));
  assert.equal(cursor.date.toISOString(), '2026-04-03T00:00:00.000Z');
  assert.equal(cursor.id, id);
});

test('expense cursor parser rejects malformed identifiers and dates', () => {
  assert.equal(parseExpenseCursor(encoded({ date: '2026-04-03', id: 'bad' })), null);
  assert.equal(parseExpenseCursor(encoded({ date: 'not-a-date', id })), null);
  assert.equal(parseExpenseCursor('not-base64-json'), null);
});

test('adding an expense cursor preserves date range and other filters', () => {
  const start = new Date('2026-04-01T00:00:00.000Z');
  const end = new Date('2026-04-30T23:59:59.999Z');
  const filter = { user: 'owner-id', category: 'Food', date: { $gte: start, $lte: end } };
  const cursor = { date: new Date('2026-04-15T12:00:00.000Z'), id };

  addExpenseCursor(filter, cursor);

  assert.equal(filter.user, 'owner-id');
  assert.equal(filter.category, 'Food');
  assert.equal(filter.date.$gte, start);
  assert.equal(filter.date.$lte, end);
  assert.deepEqual(filter.$and, [{ $or: [
    { date: { $lt: cursor.date } },
    { date: cursor.date, _id: { $lt: id } },
  ] }]);
});

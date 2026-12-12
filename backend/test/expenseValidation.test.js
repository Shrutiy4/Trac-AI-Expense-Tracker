import test from 'node:test';
import assert from 'node:assert/strict';
import { validateExpensePayload } from '../src/utils/expenseValidation.js';

test('expense notes are trimmed and bounded like other optional fields', () => {
  const valid = validateExpensePayload({ title: 'Lunch', amount: 250, date: '2026-10-09', notes: '  Team lunch  ' });
  assert.equal(valid.error, undefined);
  assert.equal(valid.fields.notes, 'Team lunch');

  const invalid = validateExpensePayload({ title: 'Lunch', amount: 250, date: '2026-10-09', notes: 'x'.repeat(501) });
  assert.match(invalid.error, /notes must be 500 characters or fewer/);
});

test('date-only manual expenses are stored at midnight in the authenticated client timezone', () => {
  const { fields, error } = validateExpensePayload({ title: 'Lunch', amount: 250, date: '2026-10-09' }, { timeZone: 'Asia/Kolkata' });
  assert.equal(error, undefined);
  assert.equal(fields.date.toISOString(), '2026-10-08T18:30:00.000Z');
  assert.match(validateExpensePayload({ title: 'Lunch', amount: 250, date: '2026-02-30' }, { timeZone: 'Asia/Kolkata' }).error, /valid expense date/);
});

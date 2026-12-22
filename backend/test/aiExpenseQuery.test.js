import test from 'node:test';
import assert from 'node:assert/strict';
import { expenseTarget, resolveAssistantPeriod, requiresClarification } from '../src/services/aiExpenseQuery.js';
import { expenseDetailRequest, unsupportedPersonalDataRequest } from '../src/services/aiIntent.js';

const now = new Date('2026-01-01T00:30:00Z');
test('calendar periods use local dates, Sunday weeks and exclusive boundaries', () => {
  const cases = [
    ['today', 'UTC', '2026-01-01T00:00:00.000Z', '2026-01-02T00:00:00.000Z'],
    ['yesterday', 'UTC', '2025-12-31T00:00:00.000Z', '2026-01-01T00:00:00.000Z'],
    ['today', 'Asia/Kolkata', '2025-12-31T18:30:00.000Z', '2026-01-01T18:30:00.000Z'],
    ['today', 'America/New_York', '2025-12-31T05:00:00.000Z', '2026-01-01T05:00:00.000Z'],
    ['this week', 'UTC', '2025-12-28T00:00:00.000Z', '2026-01-04T00:00:00.000Z'],
    ['last week', 'UTC', '2025-12-21T00:00:00.000Z', '2025-12-28T00:00:00.000Z'],
    ['last month', 'UTC', '2025-12-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'],
    ['in December', 'UTC', '2025-12-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'],
    ['on 2025-12-31', 'UTC', '2025-12-31T00:00:00.000Z', '2026-01-01T00:00:00.000Z'],
  ];
  for (const [text, zone, start, end] of cases) {
    const p = resolveAssistantPeriod(text, now, zone);
    assert.equal(p.start, start, text);
    assert.equal(p.endExclusive, end, text);
  }
  assert.ok(resolveAssistantPeriod('on 2026-02-30', now).error);
  assert.ok(resolveAssistantPeriod('today and yesterday', now).error);
});

test('targets are resolved separately from dates and support merchant plus category', () => {
  for (const name of ['Swiggy', 'Zomato', 'DMart', 'Food', 'Groceries', 'Transport', 'Unknown Store', 'Target']) {
    assert.equal(expenseTarget(`How much did I spend on ${name} this month?`).name, name);
  }
  assert.deepEqual(expenseTarget('How much did I spend at Swiggy in the category Food this month?'),
    { name: 'Swiggy', explicitMerchant: true, category: 'Food' });
  assert.equal(expenseTarget('How much did I spend on 2025-12-31?'), null);
  assert.equal(expenseDetailRequest('How much did I spend yesterday?', now).name, 'get_expense_details');
});

test('future recommendations and ambiguous periods do not become monthly facts', () => {
  for (const q of ['How much can I safely spend tomorrow?', 'What should I spend next month?',
    'How much did I spend last year?', 'How much should I save this month?']) {
    assert.equal(unsupportedPersonalDataRequest(q), true, q);
  }
  assert.equal(requiresClarification('Can I afford my Laptop goal in six months?'), false);
});

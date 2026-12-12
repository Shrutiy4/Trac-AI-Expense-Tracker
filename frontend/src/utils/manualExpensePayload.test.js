import test from 'node:test';
import assert from 'node:assert/strict';
import { buildManualExpensePayload } from './manualExpensePayload.js';

test('custom category/group creation and retry produce the same allowlisted expense payload', () => {
  const selectedCustom = {
    title: '  Lunch  ', amount: '450.50', date: '2026-10-09', merchant: '  Swiggy ',
    paymentMethod: '', notes: '  Team lunch ', category: '__create_custom_category__',
    customCategory: ' Dining ', group: '__create_custom_group__', customGroup: ' Team ',
  };
  const afterNamesAreConfirmed = {
    ...selectedCustom, category: 'Dining', customCategory: '', group: 'Team', customGroup: '',
  };

  const firstPayload = buildManualExpensePayload(selectedCustom, { category: 'Dining', group: 'Team' });
  const retryPayload = buildManualExpensePayload(afterNamesAreConfirmed, { category: 'Dining', group: 'Team' });
  assert.deepEqual(firstPayload, retryPayload);
  assert.deepEqual(JSON.parse(JSON.stringify(firstPayload)), {
    title: 'Lunch', amount: 450.5, date: '2026-10-09', merchant: 'Swiggy',
    notes: 'Team lunch', category: 'Dining', group: 'Team',
  });
  assert.equal(Object.hasOwn(firstPayload, 'customCategory'), false);
  assert.equal(Object.hasOwn(firstPayload, 'customGroup'), false);
});

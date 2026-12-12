import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTransactionTotals } from '../src/services/transactionTotals.js';

test('transaction totals combine expense and income per currency without mixing currencies', () => {
  const totals = buildTransactionTotals(
    [{ _id: 'INR', total: 10.105 }, { _id: 'USD', total: 4 }],
    [{ _id: 'INR', total: 25.25 }, { _id: 'EUR', total: 8 }],
  );
  assert.deepEqual(totals, [
    { currency: 'EUR', income: 8, expenses: 0, net: 8 },
    { currency: 'INR', income: 25.25, expenses: 10.11, net: 15.15 },
    { currency: 'USD', income: 0, expenses: 4, net: -4 },
  ]);
});

test('transaction type filter returns only the requested direction', () => {
  const expenses = [{ _id: 'INR', total: 12 }];
  const income = [{ _id: 'INR', total: 40 }];
  assert.deepEqual(buildTransactionTotals(expenses, income, 'expense'), [{ currency: 'INR', income: 0, expenses: 12, net: -12 }]);
  assert.deepEqual(buildTransactionTotals(expenses, income, 'income'), [{ currency: 'INR', income: 40, expenses: 0, net: 40 }]);
});

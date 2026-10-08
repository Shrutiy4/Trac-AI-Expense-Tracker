import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeFinancialRecord } from '../src/services/financialIngestion.js';
import Expense from '../src/models/Expense.js';
import Income from '../src/models/Income.js';

test('manual, CSV, and receipt descriptions share canonical merchant and exact identity', () => {
  const make = (source, merchant) => normalizeFinancialRecord({
    userId: 'user-1', source, direction: 'DEBIT', date: new Date('2026-05-10T10:00:00Z'),
    amount: 450, currency: 'inr', description: 'SWIGGY LTD ORDER 99', merchant,
  });
  const csv = make('CSV', 'UPI-SWIGGY-ORDER123');
  const receipt = make('RECEIPT', 'SWIGGY LTD*ORDER123');
  assert.equal(csv.normalizedMerchant, 'swiggy');
  assert.equal(receipt.normalizedMerchant, 'swiggy');
  assert.equal(csv.fingerprint, receipt.fingerprint);
});

test('AA and SMS are accepted as provenance by the normalized contract without activating integrations', () => {
  for (const source of ['ACCOUNT_AGGREGATOR', 'SMS']) {
    const result = normalizeFinancialRecord({
      userId: 'user-1', source, direction: 'DEBIT', date: '2026-05-10',
      amount: 45, currency: 'INR', description: 'UPI-SWIGGY-ORDER123',
    });
    assert.equal(result.source, source);
    assert.equal(result.inputMode, source === 'SMS' ? 'SMS Import' : 'Account Aggregator');
    assert.equal(result.normalizedMerchant, 'swiggy');
    assert.match(result.fingerprint, /^[a-f\d]{64}$/);
  }
  assert.ok(Expense.schema.path('ingestionSource').enumValues.includes('ACCOUNT_AGGREGATOR'));
  assert.ok(Expense.schema.path('ingestionSource').enumValues.includes('SMS'));
  assert.ok(Income.schema.path('ingestionSource').enumValues.includes('ACCOUNT_AGGREGATOR'));
  assert.ok(Income.schema.path('ingestionSource').enumValues.includes('SMS'));
  assert.ok(Expense.schema.path('inputMode').enumValues.includes('Account Aggregator'));
  assert.ok(Expense.schema.path('inputMode').enumValues.includes('SMS Import'));
});

test('normalizer rejects invalid direction, source, amount, currency, and dates', () => {
  const base = { userId: 'u', source: 'CSV', direction: 'CREDIT', date: '2026-05-10', amount: 10, description: 'Salary' };
  for (const changed of [{ source: 'AA_FAKE' }, { direction: 'SIDEWAYS' }, { amount: 0 }, { currency: 'R' }, { currency: 'ZZZ' }, { date: 'invalid' }]) {
    assert.throws(() => normalizeFinancialRecord({ ...base, ...changed }));
  }
});

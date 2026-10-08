import test from 'node:test';
import assert from 'node:assert/strict';
import User from '../src/models/User.js';

test('new account defaults validate before signup persists the user', () => {
  const user = new User({ username: 'schema_test', email: 'schema-test@example.test', password: 'hash' });
  assert.equal(user.weeklyBudgetCurrency, null);
  assert.equal(user.monthlyBudgetCurrency, null);
  assert.equal(user.validateSync(), undefined);
});

test('budget currency fields still reject unsupported currency codes', () => {
  const user = new User({ username: 'schema_test', email: 'schema-test@example.test', password: 'hash', weeklyBudgetCurrency: 'XYZ' });
  assert.match(user.validateSync().errors.weeklyBudgetCurrency.message, /not a valid enum value/);
});

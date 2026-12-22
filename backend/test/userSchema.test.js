import test from 'node:test';
import assert from 'node:assert/strict';
import User from '../src/models/User.js';

test('new account defaults validate before signup persists the user', async () => {
  const user = new User({ username: 'schema_test', email: 'schema-test@example.test', password: 'hash' });
  assert.equal(user.weeklyBudgetCurrency, null);
  assert.equal(user.monthlyBudgetCurrency, null);
  await user.validate();
});

test('budget currency fields still reject unsupported currency codes', async () => {
  const user = new User({ username: 'schema_test', email: 'schema-test@example.test', password: 'hash', weeklyBudgetCurrency: 'XYZ' });
  await assert.rejects(user.validate(), (error) => {
    assert.equal(error.name, 'ValidationError');
    assert.match(error.errors.weeklyBudgetCurrency.message, /not a valid enum value/);
    return true;
  });
});

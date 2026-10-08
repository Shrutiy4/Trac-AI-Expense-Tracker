import test from 'node:test';
import assert from 'node:assert/strict';
import { hasNumericClaim, verifiedFactsFallback } from '../src/services/aiAnswerSafety.js';

test('AI answer verification flags digits, percentages, currencies, and spelled-out numbers', () => {
  assert.equal(hasNumericClaim('Your expenses rose by ₹1,250.50.'), true);
  assert.equal(hasNumericClaim('Your savings rate is 18%.'), true);
  assert.equal(hasNumericClaim('You could reach it in three months.'), true);
  assert.equal(hasNumericClaim('Your goal is twice your current savings.'), true);
  assert.equal(hasNumericClaim('Your expenses rose by ١٠ percent.'), true);
  assert.equal(hasNumericClaim('Your spending rose by twenty percent.'), true);
  assert.equal(hasNumericClaim('You may need seventy-five dollars each week.'), true);
  assert.equal(hasNumericClaim('Your expenses were hundreds higher.'), true);
  assert.equal(hasNumericClaim('You are in the third month of the plan.'), true);
});

test('AI answer verification allows a qualitative explanation without numeric claims', () => {
  assert.equal(hasNumericClaim('Your recorded savings exceeded expenses this month.'), false);
  assert.match(verifiedFactsFallback(), /backend-calculated figures below/);
});

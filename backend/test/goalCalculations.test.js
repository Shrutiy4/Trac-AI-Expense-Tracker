import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateGoal, validateGoalContribution, validateGoalPayload } from '../src/utils/goalCalculations.js';

test('goal calculations match the laptop example from a fixed eight-month horizon', () => {
  const now = new Date('2026-01-01T00:00:00.000Z');
  const deadline = new Date(now.getTime() + 8 * ((365.2425 / 12) * 24 * 60 * 60 * 1000));
  const result = calculateGoal(80_000, 30_000, deadline, now);
  assert.equal(result.remainingAmount, 50_000);
  assert.equal(result.progressPercentage, 37.5);
  assert.equal(result.monthsRemaining, 8);
  assert.equal(result.requiredMonthlySaving, 6_250);
  assert.equal(result.isOverdue, false);
});

test('completed and overdue goals never produce a negative required savings amount', () => {
  const now = new Date('2026-01-01T00:00:00.000Z');
  assert.equal(calculateGoal(100, 120, new Date('2025-12-01'), now).remainingAmount, 0);
  const overdue = calculateGoal(100, 20, new Date('2025-12-01'), now);
  assert.equal(overdue.requiredMonthlySaving, null);
  assert.equal(overdue.isOverdue, true);
});

test('goal validation rejects invalid targets, saved values, and past deadlines', () => {
  const now = new Date('2026-01-01T00:00:00.000Z');
  assert.match(validateGoalPayload({ title: 'Trip', targetAmount: -1, savedAmount: 0, deadline: '2026-06-01' }, { now }).error, /positive amount/);
  assert.match(validateGoalPayload({ title: 'Trip', targetAmount: 10, savedAmount: 11, deadline: '2026-06-01' }, { now }).error, /cannot exceed/);
  assert.match(validateGoalPayload({ title: 'Trip', targetAmount: 10, savedAmount: 0, deadline: '2025-12-01' }, { now }).error, /future deadline/);
});

test('date-only goal deadlines include the selected day and allow today', () => {
  const now = new Date('2026-01-01T12:00:00.000Z');
  const todayDeadline = validateGoalPayload({ title: 'Today goal', targetAmount: 100, savedAmount: 0, deadline: '2026-01-01' }, { now });
  assert.equal(todayDeadline.error, undefined);
  assert.equal(todayDeadline.fields.deadline.toISOString(), '2026-01-01T23:59:59.999Z');
  assert.equal(calculateGoal(100, 0, new Date('2026-01-01T00:00:00.000Z'), now).isOverdue, false);
  assert.match(validateGoalPayload({ title: 'Past goal', targetAmount: 100, savedAmount: 0, deadline: '2025-12-31' }, { now }).error, /future deadline/);
  assert.match(validateGoalPayload({ title: 'Invalid date', targetAmount: 100, savedAmount: 0, deadline: '2026-02-30' }, { now }).error, /valid future deadline/);
});

test('goal contributions require a positive cent-rounded amount and a valid expected balance', () => {
  assert.deepEqual(validateGoalContribution({ amount: '25.678', expectedSavedAmount: '30' }).fields, { amount: 25.68, expectedSavedAmount: 30 });
  assert.match(validateGoalContribution({ amount: 0.001, expectedSavedAmount: 0 }).error, /at least 0.01/);
  assert.match(validateGoalContribution({ amount: 0, expectedSavedAmount: 0 }).error, /greater than zero/);
  assert.match(validateGoalContribution({ amount: 10, expectedSavedAmount: -1 }).error, /Current saved amount is invalid/);
});

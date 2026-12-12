import test from 'node:test';
import assert from 'node:assert/strict';
import { buildGoalMatch } from '../src/services/financialFacts.js';

test('goal title phrase selection is escaped, active-only, and owner-scoped', () => {
  assert.deepEqual(buildGoalMatch('owner-id', 'Laptop (Pro).'), {
    user: 'owner-id',
    status: 'ACTIVE',
    title: { $regex: '(?:^|[^A-Za-z0-9])Laptop \\(Pro\\)\\.(?:$|[^A-Za-z0-9])', $options: 'i' },
  });
  assert.deepEqual(buildGoalMatch('owner-id'), { user: 'owner-id', status: 'ACTIVE' });
});

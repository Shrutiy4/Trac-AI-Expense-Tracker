import test from 'node:test';
import assert from 'node:assert/strict';
import { createLatestRequest } from './latestRequest.js';

test('starting a newer list request aborts the old request and fences its response', () => {
  const requests = createLatestRequest();
  const older = requests.begin();
  const newer = requests.begin();

  assert.equal(older.signal.aborted, true);
  assert.equal(requests.isCurrent(older), false);
  assert.equal(requests.isCurrent(newer), true);
});

test('unmount cleanup aborts the active request and clears its current status', () => {
  const requests = createLatestRequest();
  const active = requests.begin();
  requests.abort();

  assert.equal(active.signal.aborted, true);
  assert.equal(requests.isCurrent(active), false);
});

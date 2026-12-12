import test from 'node:test';
import assert from 'node:assert/strict';
import { syncNativeDialog } from './syncNativeDialog.js';

function createFakeDialog(initiallyOpen = false) {
  const calls = [];
  return {
    open: initiallyOpen,
    calls,
    showModal() { calls.push('showModal'); this.open = true; },
    close() { calls.push('close'); this.open = false; },
  };
}

test('opening enters the native modal top layer once and remains idempotent', () => {
  const dialog = createFakeDialog();
  syncNativeDialog(dialog, true);
  syncNativeDialog(dialog, true);
  assert.deepEqual(dialog.calls, ['showModal']);
  assert.equal(dialog.open, true);
});

test('closing an open dialog calls native close and closed dialogs are unchanged', () => {
  const dialog = createFakeDialog(true);
  syncNativeDialog(dialog, false);
  syncNativeDialog(dialog, false);
  assert.deepEqual(dialog.calls, ['close']);
  assert.equal(dialog.open, false);
});

test('missing conditional dialog elements are safe during a render transition', () => {
  assert.doesNotThrow(() => syncNativeDialog(null, true));
});

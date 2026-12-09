import test from 'node:test';
import assert from 'node:assert/strict';
import { showToast, subscribeToToasts } from '../src/lib/toast.ts';

test('API notifications are dropped before mount and after provider cleanup', () => {
  assert.equal(showToast({ message: 'Before mount' }), false);
  const received = [];
  const cleanup = subscribeToToasts(options => received.push(options));
  try {
    assert.equal(showToast({ message: 'Server failed', variant: 'error', duration: 0 }), true);
    assert.deepEqual(received, [{ message: 'Server failed', variant: 'error', duration: 0 }]);
  } finally { cleanup(); }
  assert.equal(showToast({ message: 'After unmount' }), false);
});

test('empty notifications cannot replace a useful message', () => {
  const received = [];
  const cleanup = subscribeToToasts(options => received.push(options));
  try {
    showToast({ message: 'Useful message' });
    assert.equal(showToast({ message: '  ' }), false);
    assert.equal(received.length, 1);
  } finally { cleanup(); }
});

test('only the newest provider shows a toast, so a sheet host and the root never both do', () => {
  const root = [];
  const sheet = [];
  const cleanupRoot = subscribeToToasts(options => root.push(options));
  try {
    const cleanupSheet = subscribeToToasts(options => sheet.push(options));
    showToast({ message: 'While the sheet is up' });
    cleanupSheet();
    showToast({ message: 'After it closes' });
    assert.deepEqual(sheet.map(t => t.message), ['While the sheet is up']);
    assert.deepEqual(root.map(t => t.message), ['After it closes']);
  } finally { cleanupRoot(); }
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { createPermissionAlert } from '../src/lib/permission-alert-options.ts';

const tick = () => new Promise(resolve => setImmediate(resolve));

test('each denied permission offers Open Settings and a non-destructive cancel', async () => {
  for (const permission of ['photos', 'camera', 'location']) {
    let options, opened = 0;
    const alert = createPermissionAlert({ confirm: value => { options = value; },
      openSettings: async () => { opened++; }, failed: () => assert.fail('Settings should open'),
    });
    alert(permission);
    assert.equal(options.confirmLabel, 'Open Settings');
    assert.equal(options.cancelLabel, 'Not now');
    assert.notEqual(options.destructive, true);
    options.onCancel();
    assert.equal(opened, 0);
    alert(permission);
    options.onConfirm();
    await tick();
    assert.equal(opened, 1);
  }
});

test('a visible permission alert is not stacked and a dismissed one can be shown again', () => {
  const options = [];
  const alert = createPermissionAlert({ confirm: value => options.push(value), openSettings: async () => {}, failed: () => {} });
  alert('photos');
  alert('photos');
  alert('location');
  assert.equal(options.length, 1);
  options[0].onCancel();
  alert('location');
  assert.equal(options.length, 2);
  assert.equal(options[1].title, 'Location is off');
});

test('failure to open Settings is handled instead of an unhandled rejection', async () => {
  let options, failures = 0;
  const alert = createPermissionAlert({ confirm: value => { options = value; },
    openSettings: async () => { throw new Error('unavailable'); }, failed: () => failures++,
  });
  alert('camera');
  options.onConfirm();
  await tick();
  assert.equal(failures, 1);
});

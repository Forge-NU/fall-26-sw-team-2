import test from 'node:test';
import assert from 'node:assert/strict';
import { afterSheetsClose, resetSheetQueue, sheetDismissed, sheetOpened } from '../src/lib/sheet-queue.ts';

test('with no sheet up the action runs at once', () => {
  resetSheetQueue();
  let ran = false;
  afterSheetsClose(() => { ran = true; });
  assert.equal(ran, true);
});

test('with a sheet up the action waits for it to finish closing', () => {
  resetSheetQueue();
  sheetOpened();
  const ran = [];
  afterSheetsClose(() => ran.push('push /trips/new'));
  assert.deepEqual(ran, []);
  sheetDismissed();
  assert.deepEqual(ran, ['push /trips/new']);
});

test('it waits for every sheet, and runs each action once', () => {
  resetSheetQueue();
  sheetOpened();
  sheetOpened();
  let count = 0;
  afterSheetsClose(() => { count += 1; });
  sheetDismissed();
  assert.equal(count, 0);
  sheetDismissed();
  assert.equal(count, 1);
  sheetOpened();
  sheetDismissed();
  assert.equal(count, 1);
});

test('an extra dismiss never goes below zero', () => {
  resetSheetQueue();
  sheetDismissed();
  let ran = false;
  afterSheetsClose(() => { ran = true; });
  assert.equal(ran, true);
});

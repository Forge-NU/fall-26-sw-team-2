import test from 'node:test';
import assert from 'node:assert/strict';
import { visibleSheetHeight } from '../src/lib/sheet-height.ts';

// A 6.1" iPhone: 852 tall, 59 top inset, so the full sheet is about 793
const maxHeight = 793;

test('content laid out full and cut off at half height shows its top half', () => {
  assert.equal(visibleSheetHeight({ layoutHeight: 783, detent: 0.5, maxHeight }), 392);
});

test('content already sized to the half-height sheet is taken as is', () => {
  assert.equal(visibleSheetHeight({ layoutHeight: 391, detent: 0.5, maxHeight }), 391);
});

test('at full height all of it shows', () => {
  assert.equal(visibleSheetHeight({ layoutHeight: 783, detent: 1, maxHeight }), 783);
});

test('nothing laid out yet stays 0', () => {
  assert.equal(visibleSheetHeight({ layoutHeight: 0, detent: 0.5, maxHeight }), 0);
});

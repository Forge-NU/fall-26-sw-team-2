import test from 'node:test';
import assert from 'node:assert/strict';
import { keyboardOverlap } from '../src/lib/keyboard-overlap.ts';

test('a half-height sheet is covered by however much the keyboard rises into it', () => {
  // Sheet bottom at the screen bottom (852), keyboard top at 516
  assert.equal(keyboardOverlap(852, 516), 336);
});

test('a view above the keyboard needs no inset', () => {
  assert.equal(keyboardOverlap(400, 516), 0);
});

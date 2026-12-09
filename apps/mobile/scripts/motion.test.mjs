import test from 'node:test';
import assert from 'node:assert/strict';
import { MotionTokens } from '../src/constants/motion-tokens.ts';
import { springOvershoot, springSettleMs, staggerDelay } from '../src/lib/motion.ts';

const { spring, stagger, duration, maxDuration } = MotionTokens;

test('every spring settles in under half a second', () => {
  for (const [name, config] of Object.entries(spring)) {
    assert.ok(springSettleMs(config) < maxDuration, `${name} settles in ${springSettleMs(config)}ms`);
  }
});

test('springs overshoot a little, never a lot', () => {
  for (const [name, config] of Object.entries(spring)) {
    const overshoot = springOvershoot(config);
    assert.ok(overshoot > 0.02 && overshoot < 0.2, `${name} overshoots ${overshoot.toFixed(3)}`);
  }
});

test('fades and press timings stay well under the limit', () => {
  for (const [name, ms] of Object.entries(duration)) assert.ok(ms < maxDuration, name);
});

test('only the first rows of a list stagger', () => {
  assert.equal(staggerDelay(0), 0);
  assert.equal(staggerDelay(1), stagger.step);
  assert.equal(staggerDelay(stagger.maxItems - 1), (stagger.maxItems - 1) * stagger.step);
  assert.equal(staggerDelay(stagger.maxItems), null);
  assert.equal(staggerDelay(50), null);
  assert.equal(staggerDelay(-1), null);
  assert.equal(staggerDelay(1.5), null);
});

test('the whole list entrance finishes within half a second', () => {
  const lastStart = staggerDelay(stagger.maxItems - 1);
  const lastEnd = lastStart + Math.max(duration.fade, springSettleMs(spring.soft) * 0.5);
  assert.ok(lastEnd <= maxDuration, `last row done at ${lastEnd}ms`);
});

test('an over-damped spring has no overshoot', () => {
  assert.equal(springOvershoot({ damping: 40, stiffness: 100, mass: 1 }), 0);
});

test('a skeleton waits before showing, and less than the longest animation', () => {
  assert.ok(MotionTokens.skeletonDelay > 0 && MotionTokens.skeletonDelay < maxDuration);
});

import assert from 'node:assert/strict';
import test from 'node:test';

import { photoDots } from '../src/lib/photo-dots.ts';

test('up to five photos get a dot each', () => {
  assert.deepEqual(photoDots(3, 1), { dots: 3, active: 1, more: false });
  assert.deepEqual(photoDots(5, 4), { dots: 5, active: 4, more: false });
});

test('past five, the last dot is small to say there are more', () => {
  assert.deepEqual(photoDots(8, 0), { dots: 5, active: 0, more: true });
  // The current dot stops one before the small one while there are more
  assert.deepEqual(photoDots(8, 5), { dots: 5, active: 3, more: true });
  // The last photo lights the last dot, now full size
  assert.deepEqual(photoDots(8, 7), { dots: 5, active: 4, more: false });
});

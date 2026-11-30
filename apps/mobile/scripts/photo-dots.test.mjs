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

test('six photos: the small dot holds until the last photo', () => {
  assert.deepEqual(photoDots(6, 4), { dots: 5, active: 3, more: true });
  assert.deepEqual(photoDots(6, 5), { dots: 5, active: 4, more: false });
  // Five photos at the same index has no "more" dot
  assert.deepEqual(photoDots(5, 4), { dots: 5, active: 4, more: false });
  assert.deepEqual(photoDots(1, 0), { dots: 1, active: 0, more: false });
});

test('an index past the photos (a stale page from another post) lights a real dot', () => {
  assert.deepEqual(photoDots(2, 4), { dots: 2, active: 1, more: false });
  assert.deepEqual(photoDots(3, -1), { dots: 3, active: 0, more: false });
});

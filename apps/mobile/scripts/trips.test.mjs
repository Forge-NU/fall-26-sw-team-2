import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultTripPhoto, isActiveTrip, pickSuggestedTrip } from '../src/lib/trips.ts';

const today = '2026-10-05';

const trip = (overrides) => ({
  id: 'trip-1',
  status: 'draft',
  startDate: '2026-10-03',
  endDate: '2026-10-06',
  ...overrides,
});

test('a trip is active when it is a draft and today is within its dates', () => {
  assert.equal(isActiveTrip(trip(), today), true);
  assert.equal(isActiveTrip(trip({ startDate: today, endDate: today }), today), true);
  assert.equal(isActiveTrip(trip({ status: 'published' }), today), false);
  assert.equal(isActiveTrip(trip({ startDate: '2026-10-06' }), today), false);
  assert.equal(isActiveTrip(trip({ endDate: '2026-10-04' }), today), false);
});

test('the suggested trip is the active one that started most recently', () => {
  const older = trip({ id: 'older', startDate: '2026-10-01' });
  const newer = trip({ id: 'newer', startDate: '2026-10-04' });
  const published = trip({ id: 'published', status: 'published', startDate: today });
  const upcoming = trip({ id: 'upcoming', startDate: '2026-10-10', endDate: '2026-10-12' });

  assert.equal(pickSuggestedTrip([older, published, newer, upcoming], today)?.id, 'newer');
  assert.equal(pickSuggestedTrip([published, upcoming], today), null);
  assert.equal(pickSuggestedTrip([], today), null);
});

test("the default trip photo is the first post's first image, like the API", () => {
  const photo = (id) => ({ id, mediaType: 'image', url: `https://s3/${id}.jpg` });
  const video = (id) => ({ id, mediaType: 'video', url: `https://s3/${id}.mp4` });
  assert.equal(defaultTripPhoto([{ media: [video('v'), photo('a')] }, { media: [photo('b')] }]).id, 'a');
  // A first post with only a video means no default, even if later posts have photos
  assert.equal(defaultTripPhoto([{ media: [video('v')] }, { media: [photo('b')] }]), null);
  assert.equal(defaultTripPhoto([]), null);
});

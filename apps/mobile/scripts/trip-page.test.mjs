import test from 'node:test';
import assert from 'node:assert/strict';

import {
  dayAnchor,
  dayAtOffset,
  defaultTab,
  fallbackDay,
  initialDay,
  peopleNames,
  placeAnchor,
  postAnchor,
  postScrollTarget,
  readingLine,
  tripShareContent,
  tripWhereWhen,
} from '../src/lib/trip-page.ts';

const location = (id, name) => ({ id, name, address: null, city: null });
// `place` is a location, a custom name, or null for no location (#143 POST-4)
const post = (id, visitedOn, place) => ({
  id,
  visitedOn,
  location: typeof place === 'object' ? place : null,
  customLocationName: typeof place === 'string' ? place : null,
  media: [],
});

const market = location('loc-market', 'Time Out Market');
const graca = location('loc-graca', 'Miradouro da Graça');
const days = ['2026-10-12', '2026-10-13', '2026-10-14'];
// Day 1: market, market, Graça, (no location), market again. Day 2: Graça.
const posts = [
  post('a', '2026-10-12', market),
  post('b', '2026-10-12', market),
  post('c', '2026-10-12', graca),
  post('d', '2026-10-12', null),
  post('e', '2026-10-12', market),
  post('f', '2026-10-13', graca),
];

test('postScrollTarget lands on the first post of a day at its day heading', () => {
  assert.deepEqual(postScrollTarget(posts, 'a', days), { day: '2026-10-12', anchor: dayAnchor('2026-10-12') });
  assert.deepEqual(postScrollTarget(posts, 'f', days), { day: '2026-10-13', anchor: dayAnchor('2026-10-13') });
});

test('postScrollTarget lands on the first post at a place at its place heading', () => {
  assert.deepEqual(postScrollTarget(posts, 'c', days), { day: '2026-10-12', anchor: placeAnchor('2026-10-12', 1) });
  // A repeat visit is its own group, with its own heading
  assert.deepEqual(postScrollTarget(posts, 'e', days), { day: '2026-10-12', anchor: placeAnchor('2026-10-12', 3) });
});

test('postScrollTarget lands on a later post, or one with no place heading, at the post', () => {
  assert.deepEqual(postScrollTarget(posts, 'b', days), { day: '2026-10-12', anchor: postAnchor('b') });
  assert.deepEqual(postScrollTarget(posts, 'd', days), { day: '2026-10-12', anchor: postAnchor('d') });
});

test('postScrollTarget opens at the top for a post it can’t find', () => {
  assert.equal(postScrollTarget(posts, 'nope', days), null);
  assert.equal(postScrollTarget(posts, undefined, days), null);
  assert.equal(postScrollTarget(posts, ['a'], days), null);
  assert.equal(postScrollTarget([], 'a', days), null);
  // A post outside the trip's days (the dates changed after an edit)
  assert.equal(postScrollTarget(posts, 'f', ['2026-10-12']), null);
});

test('dayAtOffset follows the day heading at or above the offset', () => {
  const tops = [
    { day: '2026-10-12', y: 200 },
    { day: '2026-10-13', y: 900 },
    { day: '2026-10-14', y: 1400 },
  ];
  assert.equal(dayAtOffset(tops, 0), '2026-10-12');
  assert.equal(dayAtOffset(tops, 200), '2026-10-12');
  assert.equal(dayAtOffset(tops, 899), '2026-10-12');
  assert.equal(dayAtOffset(tops, 900), '2026-10-13');
  assert.equal(dayAtOffset(tops, 5000), '2026-10-14');
  assert.equal(dayAtOffset([], 100), null);
});

test('readingLine slides to the bottom of the screen over the last screen of scrolling', () => {
  const base = { viewportHeight: 800, baseLine: 60 };
  // A long page: the line sits at baseLine until the last screen
  assert.equal(readingLine({ ...base, y: 0, contentHeight: 4000 }), 60);
  assert.equal(readingLine({ ...base, y: 2400, contentHeight: 4000 }), 2460);
  // Halfway through the last screen, halfway down
  assert.equal(readingLine({ ...base, y: 2800, contentHeight: 4000 }), 2800 + 60 + 370);
  // At the end (and past it, bouncing), the bottom of the content
  assert.equal(readingLine({ ...base, y: 3200, contentHeight: 4000 }), 4000);
  assert.equal(readingLine({ ...base, y: 3300, contentHeight: 4000 }), 4100);
  // A page that doesn't scroll
  assert.equal(readingLine({ ...base, y: 0, contentHeight: 500 }), 60);
});

test('a page just taller than the screen reaches each short day in turn', () => {
  const tops = [
    { day: '2026-10-12', y: 100 },
    { day: '2026-10-13', y: 500 },
    { day: '2026-10-14', y: 750 },
  ];
  const at = (y) => dayAtOffset(tops, readingLine({ y, viewportHeight: 800, contentHeight: 900, baseLine: 60 }));
  assert.equal(at(0), '2026-10-12');
  assert.equal(at(20), '2026-10-12');
  assert.equal(at(60), '2026-10-13');
  assert.equal(at(100), '2026-10-14');
});

test('defaultTab opens a collaborator’s empty trip on the Bucket, and everything else on Posts', () => {
  assert.equal(defaultTab({ myRole: 'collaborator', postCount: 0, hasPostParam: false }), 'bucket');
  assert.equal(defaultTab({ myRole: 'collaborator', postCount: 3, hasPostParam: false }), 'posts');
  assert.equal(defaultTab({ myRole: 'collaborator', postCount: 0, hasPostParam: true }), 'posts');
  assert.equal(defaultTab({ myRole: 'owner', postCount: 0, hasPostParam: false }), 'posts');
  assert.equal(defaultTab({ myRole: null, postCount: 0, hasPostParam: false }), 'posts');
  assert.equal(defaultTab({ myRole: undefined, postCount: 2, hasPostParam: false }), 'posts');
});

test('peopleNames lists first names in order, with you as You or you', () => {
  const person = (id, firstName, lastName = '', username = null) => ({ id, firstName, lastName, username });
  const me = person('me', 'Grace');
  const maya = person('maya', 'Maya', 'Patel');
  const leo = person('leo', 'Leo');
  assert.equal(peopleNames([me, maya, leo], 'me'), 'You, Maya and Leo');
  assert.equal(peopleNames([maya, me], 'me'), 'Maya and you');
  assert.equal(peopleNames([maya, leo], 'me'), 'Maya and Leo');
  assert.equal(peopleNames([me], 'me'), 'You');
  assert.equal(peopleNames([person('x', ' ', '', 'traveler')], 'me'), 'traveler');
  assert.equal(peopleNames([], 'me'), '');
});

test('tripWhereWhen shows the dates, or the day of an active trip', () => {
  const trip = { destination: 'Lisbon', startDate: '2026-10-12', endDate: '2026-10-18', status: 'draft' };
  assert.equal(tripWhereWhen(trip, '2026-10-01'), 'Lisbon · Oct 12 – 18');
  assert.equal(tripWhereWhen(trip, '2026-10-14'), 'Lisbon · Day 3 of 7');
  assert.equal(tripWhereWhen({ ...trip, status: 'published' }, '2026-10-14'), 'Lisbon · Oct 12 – 18');
});

test('fallbackDay is today on an active trip, else the first day with something on it', () => {
  const trip = { startDate: '2026-10-12', endDate: '2026-10-18', status: 'draft' };
  assert.equal(fallbackDay(trip, posts, [], '2026-10-14'), '2026-10-14');
  assert.equal(fallbackDay(trip, [post('x', '2026-10-15', null)], [{ storyDate: '2026-10-13' }], '2026-11-01'), '2026-10-13');
  assert.equal(fallbackDay(trip, [], [], '2026-11-01'), '2026-10-12');
});

test('initialDay accepts only one of the trip’s days', () => {
  assert.equal(initialDay('2026-10-13', days), '2026-10-13');
  assert.equal(initialDay('2026-10-20', days), null);
  assert.equal(initialDay('2', days), null);
  assert.equal(initialDay(undefined, days), null);
  assert.equal(initialDay(['2026-10-13'], days), null);
});

test('tripShareContent puts the link in the text once per platform', () => {
  const trip = { title: '5 Days in Lisbon', destination: 'Lisbon, Portugal' };
  const url = 'mobile://trips/t1';
  assert.deepEqual(tripShareContent(trip, url, 'ios'), {
    message: '5 Days in Lisbon · Lisbon, Portugal',
    url,
  });
  assert.deepEqual(tripShareContent(trip, url, 'android'), {
    message: '5 Days in Lisbon · Lisbon, Portugal\nmobile://trips/t1',
  });
});

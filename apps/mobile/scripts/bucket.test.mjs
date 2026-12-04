import test from 'node:test';
import assert from 'node:assert/strict';
import { QueryClient } from '@tanstack/react-query';

import {
  BUCKET_FULL_MESSAGE,
  bucketTotal,
  canEditNote,
  canRemove,
  isBucketFull,
  leftBucket,
  noteLength,
  noteToSend,
  noteTooLong,
  placesLabel,
  planningSubtitle,
  withNote,
  withoutItem,
  withRestoredItem,
} from '../src/lib/bucket.ts';
import { placeArea } from '../src/lib/places/area.ts';
import { placeKeys } from '../src/lib/places/save-state.ts';

const me = { id: 'me', firstName: 'Grace', lastName: 'K', username: 'grace', avatarUrl: null };
const maya = { id: 'maya', firstName: 'Maya', lastName: 'Chen', username: 'maya.chen', avatarUrl: null };
const item = (id, addedBy = me, note = null) => ({
  id,
  location: { id: `loc-${id}`, name: id, area: null, city: 'Lisbon', region: null },
  addedBy,
  note,
  createdAt: '2026-12-01T00:00:00.000Z',
});
const pages = (...pageIds) => ({
  pageParams: pageIds.map((_, i) => (i === 0 ? null : String(i))),
  pages: pageIds.map((ids, i) => ({
    items: ids.map((id) => item(id)),
    nextCursor: i < pageIds.length - 1 ? String(i + 1) : null,
  })),
});
const ids = (data) => data.pages.map((page) => page.items.map((row) => row.id));

test('you edit only your own notes, and remove yours or, as the owner, anyone’s', () => {
  const mine = item('a', me);
  const theirs = item('b', maya);
  assert.equal(canEditNote(mine, 'me'), true);
  assert.equal(canEditNote(theirs, 'me'), false);
  // The owner can remove a place but still not edit someone else's note
  assert.equal(canRemove(theirs, 'me', true), true);
  assert.equal(canRemove(theirs, 'me', false), false);
  assert.equal(canRemove(mine, 'me', false), true);
});

test('the bucket is full at 200, counting the Planning list or the rows loaded', () => {
  const planning = { pageParams: [null], pages: [{ items: [{ id: 'trip', bucketCount: 200 }], nextCursor: null }] };
  assert.equal(bucketTotal(planning, 'trip', 20), 200);
  // Not in the loaded Planning pages, or not loaded at all: the rows loaded
  assert.equal(bucketTotal(planning, 'other', 20), 20);
  assert.equal(bucketTotal(undefined, 'trip', 3), 3);
  // A Planning count that's behind (a place just added) never hides rows
  assert.equal(bucketTotal(planning, 'trip', 201), 201);
  assert.equal(isBucketFull(199), false);
  assert.equal(isBucketFull(200), true);
  assert.match(BUCKET_FULL_MESSAGE, /^This bucket is full\. It holds up to 200 places, so remove one to add another\.$/);
});

test('notes are trimmed, count characters as the API does, and empty clears them', () => {
  assert.equal(noteLength('  Go early  '), 8);
  // An emoji is one character, not two UTF-16 units
  assert.equal(noteLength('🥐'), 1);
  assert.equal(noteTooLong('x'.repeat(280)), false);
  assert.equal(noteTooLong('x'.repeat(281)), true);
  assert.equal(noteToSend('  Go early  '), 'Go early');
  assert.equal(noteToSend('   '), null);
});

test('removing and editing change one row, and leave an unloaded bucket alone', () => {
  const data = pages(['a', 'b'], ['c']);
  assert.deepEqual(ids(withoutItem(data, 'b')), [['a'], ['c']]);
  assert.equal(withNote(data, 'c', 'Sunset').pages[1].items[0].note, 'Sunset');
  assert.equal(withNote(data, 'c', 'Sunset').pages[0].items[0], data.pages[0].items[0]);
  assert.equal(withoutItem(undefined, 'a'), undefined);
  assert.equal(withNote(undefined, 'a', null), undefined);
});

test('a failed removal puts the row back where it was, keeping other changes', () => {
  const previous = pages(['a', 'b', 'c'], ['d']);
  const b = previous.pages[0].items[1];
  // b failed while c's removal went through and a new place came in first
  let current = withoutItem(withoutItem(previous, 'b'), 'c');
  current = { ...current, pages: [{ ...current.pages[0], items: [item('new'), ...current.pages[0].items] }, current.pages[1]] };
  assert.deepEqual(ids(withRestoredItem(current, previous, b)), [['new', 'a', 'b'], ['d']]);

  // The first row goes back first
  const a = previous.pages[0].items[0];
  assert.deepEqual(ids(withRestoredItem(withoutItem(previous, 'a'), previous, a)), [['a', 'b', 'c'], ['d']]);
  // c failed after b, the row before it, went (removed once c's removal had
  // started): c goes back after a, not first
  const c = previous.pages[0].items[2];
  assert.deepEqual(ids(withRestoredItem(withoutItem(withoutItem(previous, 'b'), 'c'), previous, c)), [['a', 'c'], ['d']]);
  // Already back (a refetch), or its page is gone: nothing to do
  assert.equal(withRestoredItem(previous, previous, a), previous);
  const onePage = { ...previous, pages: [previous.pages[0]] };
  const d = previous.pages[1].items[0];
  assert.equal(withRestoredItem(onePage, previous, d), onePage);
});

test('leaving a bucket clears the place’s + once nothing else saves it', () => {
  const client = new QueryClient();
  const search = ['search', 'all'];
  client.setQueryData(search, { places: [{ id: 'loc-a', savedByMe: true }] });
  const stale = () => client.getQueryCache().find({ queryKey: search }).state.isInvalidated;

  // With its own state (the Save sheet was used): patched, nothing refetches
  client.setQueryData(placeKeys.state('loc-a'), { personal: false, buckets: ['trip', 'other'], saved: true, pending: false });
  leftBucket(client, 'loc-a', 'trip');
  assert.deepEqual(client.getQueryData(placeKeys.state('loc-a')), { personal: false, buckets: ['other'], saved: true, pending: false });
  leftBucket(client, 'loc-a', 'other');
  assert.equal(client.getQueryData(placeKeys.state('loc-a')).saved, false);
  assert.equal(stale(), false);

  // While the sheet is changing it: left alone
  const pending = { personal: false, buckets: ['trip'], saved: true, pending: true };
  client.setQueryData(placeKeys.state('loc-a'), pending);
  leftBucket(client, 'loc-a', 'trip');
  assert.deepEqual(client.getQueryData(placeKeys.state('loc-a')), pending);

  // Without it, only the server knows: the lists carrying its flag refetch
  leftBucket(client, 'loc-b', 'trip');
  assert.equal(client.getQueryData(placeKeys.state('loc-b')), undefined);
  assert.equal(stale(), true);
  client.clear();
});

test('Planning rows: dates and places, and whose trip it is when it isn’t yours', () => {
  const trip = { owner: me, startDate: '2026-10-12', endDate: '2026-10-18', bucketCount: 4 };
  assert.equal(planningSubtitle(trip, 'me'), 'Oct 12 – 18 · 4 places');
  assert.equal(planningSubtitle({ ...trip, bucketCount: 0 }, 'me'), 'Oct 12 – 18 · No places yet');
  assert.equal(planningSubtitle({ ...trip, bucketCount: 1 }, 'me'), 'Oct 12 – 18 · 1 place');
  assert.equal(
    planningSubtitle({ ...trip, owner: maya, startDate: '2027-04-03', endDate: '2027-04-09' }, 'me'),
    "Maya's trip · Apr 3 – 9 · 4 places",
  );
  assert.equal(placesLabel(12), '12 places');
});

test('a row shows the place’s area, else its city or region, never the address', () => {
  assert.equal(placeArea({ area: 'Cais do Sodré', city: 'Lisbon', region: null, address: 'Av. 24 de Julho' }), 'Cais do Sodré');
  assert.equal(placeArea({ city: 'Lisbon', region: 'Lisboa', address: 'Rua X' }), 'Lisbon');
  assert.equal(placeArea({ area: ' ', city: null, region: 'Lisboa' }), 'Lisboa');
  assert.equal(placeArea({ area: null, city: null, region: null, address: 'Rua X' }), '');
});

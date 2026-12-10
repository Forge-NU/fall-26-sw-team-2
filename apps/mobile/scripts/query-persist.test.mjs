import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_SAVED_TRIPS,
  cacheBuster,
  cacheStorageKey,
  shouldSaveQueryKey,
  trimForStorage,
} from '../src/lib/query-persist-rules.ts';

const me = 'u-me';

test('the first screens people open are saved', () => {
  for (const key of [
    ['feed', 'friends'],
    ['me', 'profile'],
    ['me', 'trips', 'planning'],
    ['me', 'trips', 'active'],
    ['me', 'notifications', 'list'],
    ['me', 'notifications', 'unread-count'],
    ['me', 'saved', 'trips'],
    ['users', me, 'trips', 'pages'],
    ['users', me, 'posts'],
    ['users', me, 'profile'],
    ['trips', 't1'],
    ['trips', 't1', 'posts'],
  ]) {
    assert.equal(shouldSaveQueryKey(key, me), true, JSON.stringify(key));
  }
});

test('searches, the map, other people and side lists load fresh', () => {
  for (const key of [
    ['search', 'all', 'lisbon', '{}'],
    ['map', 'pins', null, 'everyone', null],
    ['locations', 'l1', 'everyone', 'detail'],
    ['users', 'someone-else', 'profile'],
    ['users', 'someone-else', 'trips', 'pages'],
    ['users', me, 'follow-status'],
    ['trips', 't1', 'stories'],
    ['trip-invites', 't1'],
    ['trip-members', 't1'],
    ['posts', 'p1', 'detail'],
    ['stories', 'feed'],
  ]) {
    assert.equal(shouldSaveQueryKey(key, me), false, JSON.stringify(key));
  }
});

test('each account has its own storage key, and the buster follows the app version', () => {
  assert.notEqual(cacheStorageKey('a'), cacheStorageKey('b'));
  assert.notEqual(cacheBuster('1.0.0'), cacheBuster('1.0.1'));
  assert.equal(cacheBuster(undefined), cacheBuster(undefined));
});

const query = (queryKey, data, dataUpdatedAt = 0) => ({ queryKey, queryHash: JSON.stringify(queryKey), state: { data, dataUpdatedAt } });

test('a paged list keeps only its first page', () => {
  const feed = query(['feed', 'friends'], { pages: [{ items: [1] }, { items: [2] }], pageParams: [null, 'c2'] });
  const [trimmed] = trimForStorage([feed]);
  assert.deepEqual(trimmed.state.data, { pages: [{ items: [1] }], pageParams: [null] });
  // The original isn't changed
  assert.equal(feed.state.data.pages.length, 2);
});

test('plain data is saved as it is', () => {
  const profile = query(['me', 'profile'], { id: me });
  assert.deepEqual(trimForStorage([profile])[0], profile);
});

test("Google's place names and addresses are never saved (LOC-8)", () => {
  const google = {
    id: 'loc-1', provider: 'google', providerPlaceId: 'ChIJ_tatte', name: 'Tatte Bakery & Cafe',
    address: '1288 Massachusetts Ave', city: 'Cambridge', region: 'MA', countryCode: 'US', area: 'Harvard Square',
    latitude: 42.37, longitude: -71.11, category: 'food', rating: null,
  };
  const geoapify = { ...google, id: 'loc-2', provider: 'geoapify', providerPlaceId: 'n1', name: 'Pastéis de Belém' };
  const feed = query(['feed', 'friends'], { pages: [{ items: [{ post: { location: google } }, { post: { location: geoapify } }] }], pageParams: [null] });
  const [saved] = trimForStorage([feed]);
  const [first, second] = saved.state.data.pages[0].items;
  assert.deepEqual(first.post.location, {
    ...google, name: 'Place', address: null, city: null, region: null, countryCode: null, area: null,
  });
  assert.equal(second.post.location.name, 'Pastéis de Belém');
  // What's on screen keeps its names
  assert.equal(google.name, 'Tatte Bakery & Cafe');
});

test('only the most recently loaded trips are kept, each with its posts', () => {
  const queries = [];
  for (let i = 0; i < MAX_SAVED_TRIPS + 5; i++) {
    queries.push(query(['trips', `t${i}`], { id: `t${i}` }, i));
    queries.push(query(['trips', `t${i}`, 'posts'], [], i));
  }
  const kept = trimForStorage(queries);
  const ids = new Set(kept.map((q) => q.queryKey[1]));
  assert.equal(ids.size, MAX_SAVED_TRIPS);
  assert.ok(ids.has(`t${MAX_SAVED_TRIPS + 4}`), 'newest kept');
  assert.ok(!ids.has('t0'), 'oldest dropped');
  assert.equal(kept.length, MAX_SAVED_TRIPS * 2);
});

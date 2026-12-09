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

test('plain data passes through untouched', () => {
  const profile = query(['me', 'profile'], { id: me });
  assert.equal(trimForStorage([profile])[0], profile);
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

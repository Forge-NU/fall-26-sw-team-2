import test from 'node:test';
import assert from 'node:assert/strict';
import { createToggleSync } from '../src/lib/toggle-sync.ts';
import { containsTarget, removeEverywhere, removeTripEverywhere, updateEverywhere, uniqueById, withLike, withLikerFollowing, withSave } from '../src/lib/engagement-cache.ts';

// A fake server: each send waits until the test resolves it
function harness() {
  const sent = [];
  const shown = [];
  const settled = [];
  const failed = [];
  const pending = [];
  const sync = createToggleSync({
    send: (value) => {
      sent.push(value);
      return new Promise((resolve, reject) => pending.push({ value, resolve, reject }));
    },
    read: (result) => result.liked,
    show: (value) => shown.push(value),
    settle: (result) => settled.push(result),
    fail: (_error, confirmed) => failed.push(confirmed),
  });
  const next = async () => {
    await new Promise((resolve) => setImmediate(resolve));
    return pending.shift();
  };
  return { sync, sent, shown, settled, failed, next };
}

test('a tap shows at once and settles with the server result', async () => {
  const h = harness();
  h.sync.toggle(false);
  assert.deepEqual(h.shown, [true]);
  (await h.next()).resolve({ liked: true, likeCount: 5 });
  await h.next();
  assert.deepEqual(h.sent, [true]);
  assert.deepEqual(h.settled, [{ liked: true, likeCount: 5 }]);
});

test('tapping twice while a request is out sends one request, then undoes it', async () => {
  const h = harness();
  h.sync.toggle(false);
  h.sync.toggle(true);
  h.sync.toggle(false);
  h.sync.toggle(true);
  assert.deepEqual(h.shown, [true, false, true, false]);
  (await h.next()).resolve({ liked: true, likeCount: 1 });
  (await h.next()).resolve({ liked: false, likeCount: 0 });
  await h.next();
  assert.deepEqual(h.sent, [true, false]);
  assert.deepEqual(h.settled, [{ liked: false, likeCount: 0 }]);
});

test('a double tap that lands back on the sent value sends nothing more', async () => {
  const h = harness();
  h.sync.toggle(false);
  h.sync.toggle(true);
  h.sync.toggle(false);
  (await h.next()).resolve({ liked: true, likeCount: 1 });
  await h.next();
  assert.deepEqual(h.sent, [true]);
  assert.equal(h.settled.length, 1);
});

test('a failure goes back to the last value the server confirmed', async () => {
  const h = harness();
  h.sync.toggle(false);
  (await h.next()).reject(new TypeError('Network request failed'));
  await h.next();
  assert.deepEqual(h.failed, [false]);
  assert.equal(h.settled.length, 0);
  // and the next tap starts fresh
  h.sync.toggle(false);
  (await h.next()).resolve({ liked: true, likeCount: 1 });
  await h.next();
  assert.deepEqual(h.settled, [{ liked: true, likeCount: 1 }]);
});

test('a second tap before the screen re-renders still undoes the first', async () => {
  const h = harness();
  h.sync.toggle(false);
  h.sync.toggle(false); // same stale value from the last render
  assert.deepEqual(h.shown, [true, false]);
  (await h.next()).resolve({ liked: true, likeCount: 1 });
  (await h.next()).resolve({ liked: false, likeCount: 0 });
  await h.next();
  assert.deepEqual(h.sent, [true, false]);
  assert.deepEqual(h.settled, [{ liked: false, likeCount: 0 }]);
});

const post = { id: 'p1', likeCount: 2, saveCount: 0, likedByMe: false, savedByMe: false };
const trip = { id: 'p1', postCount: 3, saveCount: 1, savedByMe: true };

test('withLike moves the count by one, or takes the server count', () => {
  assert.deepEqual(withLike(post, true), { ...post, likedByMe: true, likeCount: 3 });
  assert.equal(withLike(post, false), post);
  assert.deepEqual(withLike(post, true, 9), { ...post, likedByMe: true, likeCount: 9 });
  assert.equal(withLike({ ...post, likeCount: 0, likedByMe: true }, false).likeCount, 0);
  assert.deepEqual(withSave(trip, false), { ...trip, savedByMe: false, saveCount: 0 });
});

test('updateEverywhere reaches posts in infinite lists and leaves other data alone', () => {
  const other = { id: 'p2', likeCount: 1 };
  const data = { pages: [{ items: [post, other], nextCursor: null }], pageParams: [null] };
  const next = updateEverywhere(data, 'post', 'p1', (item) => withLike(item, true));
  assert.equal(next.pages[0].items[0].likedByMe, true);
  assert.equal(next.pages[0].items[1], other);
  assert.equal(next.pageParams, data.pageParams);
  assert.equal(updateEverywhere(data, 'post', 'nope', () => ({})), data);
});

test('a trip and a post with the same id are told apart', () => {
  assert.equal(containsTarget({ items: [trip] }, 'post', 'p1'), false);
  assert.equal(containsTarget({ items: [trip] }, 'trip', 'p1'), true);
  assert.equal(containsTarget(undefined, 'post', 'p1'), false);
});

test('withLikerFollowing updates one person on a likes list', () => {
  const liker = { id: 'u1', username: 'maya', isFollowing: false, likedAt: '2026-10-01T00:00:00Z' };
  const data = { pages: [{ items: [liker], nextCursor: null }] };
  assert.equal(withLikerFollowing(data, 'u1', true).pages[0].items[0].isFollowing, true);
  assert.equal(withLikerFollowing(data, 'u1', false), data);
});

test('uniqueById keeps the first of each id', () => {
  assert.deepEqual(uniqueById([{ id: 'a', n: 1 }, { id: 'b' }, { id: 'a', n: 2 }]), [{ id: 'a', n: 1 }, { id: 'b' }]);
});

test('removeEverywhere drops a deleted post from every list and page', () => {
  const a = { id: 'p1', likeCount: 0 };
  const b = { id: 'p2', likeCount: 3 };
  const trip = { id: 'p1', postCount: 2 };
  const pages = { pages: [{ items: [a, b], nextCursor: 'c' }, { items: [a], nextCursor: null }], pageParams: [null, 'c'] };
  const next = removeEverywhere(pages, 'post', 'p1');
  assert.deepEqual(next.pages.map((page) => page.items), [[b], []]);
  assert.deepEqual(removeEverywhere([a, b], 'post', 'p1'), [b]);
  // A trip with the same id isn't a post
  const trips = [trip];
  assert.equal(removeEverywhere(trips, 'post', 'p1'), trips);
  // Nothing matched: same object back
  const other = [b];
  assert.equal(removeEverywhere(other, 'post', 'p1'), other);
  assert.equal(removeEverywhere(undefined, 'post', 'p1'), undefined);
});

// #189: a deleted trip leaves every list, with its feed card and its posts
test('removeTripEverywhere drops the trip, its feed card and its posts', () => {
  const trip = { id: 't1', postCount: 2, title: 'Lisbon' };
  const other = { id: 't2', postCount: 1, title: 'Porto' };
  const post = { id: 'p1', tripId: 't1', likeCount: 0 };
  const otherPost = { id: 'p2', tripId: 't2', likeCount: 3 };
  const data = {
    pages: [
      {
        items: [{ trip, likeCount: 4, wheelPosts: [] }, { trip: other, likeCount: 0, wheelPosts: [] }],
        nextCursor: null,
      },
    ],
    savedTrips: [trip, other],
    savedPosts: [post, otherPost],
  };

  const next = removeTripEverywhere(data, 't1');

  assert.deepEqual(next.pages[0].items.map((item) => item.trip.id), ['t2']);
  assert.deepEqual(next.savedTrips, [other]);
  assert.deepEqual(next.savedPosts, [otherPost]);
});

test('removeTripEverywhere leaves unrelated data as it is', () => {
  const data = { items: [{ id: 't2', postCount: 1 }], post: { id: 'p1', tripId: 't1', likeCount: 0 } };
  // A post on its own (post detail) isn't in a list, so it stays
  assert.equal(removeTripEverywhere(data, 't1'), data);
  assert.equal(removeTripEverywhere(undefined, 't1'), undefined);
});

test('postStats shows likes, comments and saves only when the viewer can use them', async () => {
  const { postStats } = await import('../src/components/content/engagement-stats.ts');
  const post = { id: 'p1', likeCount: 2, commentCount: 1, saveCount: 0, likedByMe: false, savedByMe: false, canInteract: true };
  const open = () => {};
  assert.deepEqual(postStats(post, { onCommentsPress: open }).map((stat) => stat.key), ['likes', 'comments', 'saves']);
  // A collaborator on a trip that isn't published yet: the API turns them all down
  assert.deepEqual(postStats({ ...post, canInteract: false }, { onCommentsPress: open }), []);
});

test('findEverywhere finds a trip inside a feed card, however deep, and nothing else', async () => {
  const { findEverywhere } = await import('../src/lib/engagement-cache.ts');
  const trip = { id: 't1', postCount: 2, myRole: null, title: 'Porto' };
  const feed = { pages: [{ items: [{ trip, likeCount: 3, wheelPosts: [] }] }], pageParams: [null] };
  assert.equal(findEverywhere(feed, 'trip', 't1'), trip);
  assert.equal(findEverywhere(feed, 'trip', 'missing'), undefined);
  // A post with the same id isn't a trip
  assert.equal(findEverywhere([{ id: 't1', likeCount: 1 }], 'trip', 't1'), undefined);
});

import test from 'node:test';
import assert from 'node:assert/strict';

import { getSessionUserId, onSessionUserChange, setSessionUser } from '../src/lib/session.ts';
import { LEGACY_DRAFTS_KEY, createDraftStore, draftsKey } from '../src/lib/post-drafts-store.ts';

// #184: nothing of one account carries over to the next sign-in on the phone

function memoryStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: async (key) => data.get(key) ?? null,
    setItem: async (key, value) => void data.set(key, value),
    removeItem: async (key) => void data.delete(key),
  };
}

const draft = (id, extra = {}) => ({
  id,
  tripId: 'trip-1',
  visitedOn: '2026-10-12',
  caption: '',
  location: null,
  photos: [],
  status: 'failed',
  error: null,
  updatedAt: '2026-10-12T00:00:00Z',
  ...extra,
});

const tick = () => new Promise((resolve) => setImmediate(resolve));

test('session listeners run only when the user actually changes', () => {
  setSessionUser(null);
  const calls = [];
  const stop = onSessionUserChange((next, previous) => calls.push([next, previous]));
  setSessionUser('user_a');
  setSessionUser('user_a');
  setSessionUser('user_b');
  setSessionUser(null);
  stop();
  setSessionUser('user_c');
  assert.deepEqual(calls, [
    ['user_a', null],
    ['user_b', 'user_a'],
    [null, 'user_b'],
  ]);
  assert.equal(getSessionUserId(), 'user_c');
  setSessionUser(null);
});

test("drafts are stored per account, and the next account sees none of the last one's", async () => {
  setSessionUser(null);
  const storage = memoryStorage();
  const store = createDraftStore(storage);

  setSessionUser('user_a');
  await store.saveDraft(draft('a1'));
  assert.deepEqual((await store.listDrafts()).map((d) => d.id), ['a1']);
  assert.ok(storage.data.has(draftsKey('user_a')));

  // A's session ends without Sign out, and B signs in
  setSessionUser(null);
  assert.deepEqual(await store.listDrafts(), []);
  setSessionUser('user_b');
  assert.deepEqual(await store.listDrafts(), []);
  assert.equal(await store.getDraft('a1'), null);

  // A's draft is still there when A comes back
  setSessionUser('user_a');
  assert.deepEqual((await store.listDrafts()).map((d) => d.id), ['a1']);
  setSessionUser(null);
});

test('subscribers switch to the new account when the session changes', async () => {
  setSessionUser(null);
  const storage = memoryStorage({
    [draftsKey('user_a')]: JSON.stringify([draft('a1')]),
    [draftsKey('user_b')]: JSON.stringify([draft('b1')]),
  });
  const store = createDraftStore(storage);
  setSessionUser('user_a');

  const seen = [];
  const stop = store.subscribeToDrafts((drafts) => seen.push(drafts.map((d) => d.id)));
  await tick();
  setSessionUser(null);
  setSessionUser('user_b');
  await tick();
  stop();

  // A subscriber may get the same list twice while it loads; only changes matter
  const changes = seen.filter((ids, i) => i === 0 || ids.join() !== seen[i - 1].join());
  assert.deepEqual(changes, [['a1'], [], ['b1']]);
  setSessionUser(null);
});

test("an upload that outlives its session saves to the account it started on", async () => {
  setSessionUser(null);
  const storage = memoryStorage();
  const store = createDraftStore(storage);
  setSessionUser('user_a');
  const seen = [];
  store.subscribeToDrafts((drafts) => seen.push(drafts.map((d) => d.id)));
  await tick();

  setSessionUser('user_b');
  await tick();
  await store.saveDraft(draft('a1', { error: 'Signed out' }), 'user_a');

  assert.deepEqual(JSON.parse(storage.data.get(draftsKey('user_a'))).map((d) => d.id), ['a1']);
  assert.deepEqual(await store.listDrafts(), []);
  // B's screens never saw it
  assert.ok(seen.every((ids) => !ids.includes('a1')));
  setSessionUser(null);
});

test('drops the old shared drafts, since there is no telling whose they are', async () => {
  setSessionUser(null);
  const storage = memoryStorage({ [LEGACY_DRAFTS_KEY]: JSON.stringify([draft('old')]) });
  const store = createDraftStore(storage);
  setSessionUser('user_b');

  assert.deepEqual(await store.listDrafts(), []);
  await tick();
  assert.equal(storage.data.has(LEGACY_DRAFTS_KEY), false);
  setSessionUser(null);
});

test("saving a draft while signed out fails instead of going to the next account", async () => {
  setSessionUser(null);
  const store = createDraftStore(memoryStorage());
  await assert.rejects(store.saveDraft(draft('x')), /Not signed in/);
});

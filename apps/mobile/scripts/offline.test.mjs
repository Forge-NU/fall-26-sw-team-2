import assert from 'node:assert/strict';
import test from 'node:test';
import { onlineManager } from '@tanstack/react-query';
import { runWhenOnline, CancelledOnlineAction, captureActionSession } from '../src/lib/online-actions.ts';
import { isNetworkOnline } from '../src/lib/network-state.ts';
import { setSessionUser } from '../src/lib/session.ts';
import { createToggleSync } from '../src/lib/toggle-sync.ts';
import { withMock } from '../src/api/mock.ts';

const tick = () => new Promise(resolve => setImmediate(resolve));
const deferred = () => {
  let resolve, reject;
  const promise = new Promise((a, b) => { resolve = a; reject = b; });
  return { resolve, reject, promise };
};

test('disconnect and unreachable internet are offline, an unknown probe is not', () => {
  assert.equal(isNetworkOnline({ isConnected: false, isInternetReachable: null }), false);
  assert.equal(isNetworkOnline({ isConnected: true, isInternetReachable: false }), false);
  assert.equal(isNetworkOnline({ isConnected: true, isInternetReachable: true }), true);
  assert.equal(isNetworkOnline({ isConnected: null, isInternetReachable: null }), true);
});

test('offline actions wait without sending, then resume once', async () => {
  setSessionUser('A');
  onlineManager.setOnline(false);
  let calls = 0;
  const result = runWhenOnline(async () => ++calls);
  await tick();
  assert.equal(calls, 0);
  onlineManager.setOnline(true);
  assert.equal(await result, 1);
  onlineManager.setOnline(true);
  assert.equal(calls, 1);
});

test('a connection lost during send retries on reconnect, without treating HTTP errors as offline', async () => {
  onlineManager.setOnline(true);
  let calls = 0;
  const result = runWhenOnline(async () => {
    if (++calls === 1) {
      onlineManager.setOnline(false);
      throw new TypeError('Network request failed');
    }
    return 'saved';
  });
  await tick();
  assert.equal(calls, 1);
  onlineManager.setOnline(true);
  assert.equal(await result, 'saved');
  assert.equal(calls, 2);
  const forbidden = new Error('403');
  await assert.rejects(runWhenOnline(async () => { throw forbidden; }), error => error === forbidden);
});

test('queued work is cancelled on sign-out, even if the same account signs back in', async () => {
  setSessionUser('A');
  onlineManager.setOnline(false);
  let calls = 0;
  const result = runWhenOnline(async () => ++calls);
  const cancelled = assert.rejects(result, CancelledOnlineAction);
  setSessionUser(null);
  setSessionUser('A');
  onlineManager.setOnline(true);
  await cancelled;
  assert.equal(calls, 0);
});

test('an in-flight old-account response cannot settle or roll back the new account', async () => {
  setSessionUser('A');
  const send = deferred();
  let settled = 0, failed = 0;
  const toggle = createToggleSync({
    isActive: captureActionSession(), send: () => runWhenOnline(() => send.promise),
    read: value => value, show: () => {}, settle: () => settled++, fail: () => failed++,
  });
  toggle.toggle(false);
  await tick();
  setSessionUser('B');
  send.resolve(true);
  await tick();
  assert.equal(settled, 0);
  assert.equal(failed, 0);
});

test('repeated offline taps keep one request in flight and reach the last selection', async () => {
  onlineManager.setOnline(false);
  const sent = [], shown = [];
  let settled = false, failed = 0;
  const toggle = createToggleSync({
    send: value => runWhenOnline(async () => { sent.push(value); return value; }),
    read: value => value, show: value => shown.push(value),
    settle: value => { settled = value; }, fail: () => failed++,
  });
  toggle.toggle(false);
  toggle.toggle(true);
  toggle.toggle(false);
  await tick();
  assert.deepEqual(shown, [true, false, true]);
  assert.deepEqual(sent, []);
  onlineManager.setOnline(true);
  await tick();
  assert.deepEqual(sent, [true]);
  assert.equal(settled, true);
  assert.equal(failed, 0);
});

test('withMock queues opted-in endpoints in both real and mock modes', async () => {
  const mode = process.env.EXPO_PUBLIC_API_MOCKS;
  try {
    for (const value of ['all', 'none']) {
      process.env.EXPO_PUBLIC_API_MOCKS = value;
      onlineManager.setOnline(false);
      const calls = [];
      const endpoint = withMock({ queueOffline: true, live: true,
        mock: async () => { calls.push('mock'); }, real: async () => { calls.push('real'); },
      });
      const result = endpoint();
      await tick();
      assert.deepEqual(calls, []);
      onlineManager.setOnline(true);
      await result;
      assert.deepEqual(calls, [value === 'all' ? 'mock' : 'real']);
    }
  } finally {
    onlineManager.setOnline(true);
    if (mode === undefined) delete process.env.EXPO_PUBLIC_API_MOCKS;
    else process.env.EXPO_PUBLIC_API_MOCKS = mode;
  }
});

test('a late network event is checked before rolling back a failed fetch', async () => {
  const { setConnectionProbe } = await import('../src/lib/online-actions.ts');
  onlineManager.setOnline(true);
  let calls = 0;
  const removeProbe = setConnectionProbe(async () => false);
  try {
    const result = runWhenOnline(async () => {
      if (++calls === 1) throw new TypeError('Network request failed');
      return 'saved';
    });
    await tick();
    assert.equal(onlineManager.isOnline(), false);
    assert.equal(calls, 1);
    onlineManager.setOnline(true);
    assert.equal(await result, 'saved');
  } finally { removeProbe(); onlineManager.setOnline(true); }
});

test('real like/save/follow endpoints wait offline; reads do not opt into this queue', async () => {
  const mode = process.env.EXPO_PUBLIC_API_MOCKS;
  const fetch = globalThis.fetch;
  process.env.EXPO_PUBLIC_API_MOCKS = 'none';
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({ path: new URL(url).pathname, method: options.method });
    return new Response(JSON.stringify({ liked: true, saved: true, likeCount: 1, saveCount: 1 }), {
      status: 200, headers: { 'Content-Type': 'application/json' },
    });
  };
  try {
    const { likePost, unlikePost, saveItem, unsaveItem, followUser: likeFollow, unfollowUser: likeUnfollow } = await import('../src/api/engagement.ts');
    const { followUser, unfollowUser } = await import('../src/api/profiles.ts');
    const { savePlace, unsavePlace } = await import('../src/api/places.ts');
    onlineManager.setOnline(false);
    const work = [likePost('post'), unlikePost('post'), saveItem('trip', 'trip'), unsaveItem('post', 'post'),
      followUser('person'), unfollowUser('person'), likeFollow('person'), likeUnfollow('person'), savePlace('place'), unsavePlace('place')];
    await tick();
    assert.equal(calls.length, 0);
    onlineManager.setOnline(true);
    await Promise.all(work);
    assert.equal(calls.length, 10);
    assert.equal(calls.filter(call => call.path.endsWith('/follow')).length, 4);
    assert.equal(calls.filter(call => call.path.endsWith('/save')).length, 4);
    onlineManager.setOnline(false);
    const read = withMock({ live: true, real: async () => 'read', mock: async () => 'mock' });
    assert.equal(await read(), 'read');
  } finally {
    onlineManager.setOnline(true);
    globalThis.fetch = fetch;
    if (mode === undefined) delete process.env.EXPO_PUBLIC_API_MOCKS;
    else process.env.EXPO_PUBLIC_API_MOCKS = mode;
  }
});

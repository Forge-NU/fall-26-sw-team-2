import test from 'node:test';
import assert from 'node:assert/strict';
import { QueryClient } from '@tanstack/react-query';
import {
  canRemoveBucket,
  createPlaceSaveActions,
  placeKeys,
  withPlaceSaved,
} from '../src/lib/places/save-state.ts';
import { allPages } from '../src/lib/places/sheet-state.ts';

const place = {
  id: 'place-a',
  provider: 'geoapify',
  name: 'Time Out',
  savedByMe: false,
};
const deferred = () => {
  let resolve, reject;
  const promise = new Promise((a, b) => {
    resolve = a;
    reject = b;
  });
  return { promise, resolve, reject };
};
const tick = () => new Promise((resolve) => setImmediate(resolve));
function setup(send = async () => {}, readFlag) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  client.setQueryData(placeKeys.saved, {
    pages: [{ items: [], nextCursor: null }],
    pageParams: [null],
  });
  client.setQueryData(['search', 'all'], {
    places: [place],
    posts: [{ id: 'post', savedByMe: false, location: place }],
  });
  let failures = 0,
    undo;
  const actions = createPlaceSaveActions(
    client,
    { save: send, unsave: send, readFlag },
    {
      failure: () => failures++,
      removed: (_, callback) => {
        undo = callback;
      },
    },
  );
  return { client, actions, failures: () => failures, undo: () => undo?.() };
}
const savedItems = (client) =>
  client.getQueryData(placeKeys.saved).pages.flatMap((p) => p.items);

test('location patch changes previews and nested places without changing post bookmarks', () => {
  const original = {
    savedByMe: false,
    location: place,
    custom: { ...place, provider: 'custom' },
  };
  const next = withPlaceSaved(original, place.id, true);
  assert.equal(next.savedByMe, false);
  assert.equal(next.location.savedByMe, true);
  assert.equal(next.custom.savedByMe, false);
  assert.equal(original.location.savedByMe, false);
});
test('optimistic save appears immediately; a duplicate tap sends once', async () => {
  const request = deferred();
  let calls = 0;
  const s = setup(() => {
    calls++;
    return request.promise;
  });
  const first = s.actions.personal(place, true);
  await tick();
  assert.equal(savedItems(s.client).length, 1);
  assert.equal(
    s.client.getQueryData(['search', 'all']).places[0].savedByMe,
    true,
  );
  assert.equal(await s.actions.personal(place, true), false);
  request.resolve();
  await first;
  assert.equal(calls, 1);
  s.client.clear();
});
test('failed save rolls back the list and flags and reports the error', async () => {
  const s = setup(async () => {
    throw new Error('offline');
  });
  assert.equal(await s.actions.personal(place, true), false);
  assert.equal(savedItems(s.client).length, 0);
  assert.equal(
    s.client.getQueryData(['search', 'all']).places[0].savedByMe,
    false,
  );
  assert.equal(s.failures(), 1);
  s.client.clear();
});
test('failure for one place does not roll back another successful save', async () => {
  const first = deferred();
  const s = setup((id) =>
    id === place.id ? first.promise : Promise.resolve(),
  );
  const a = s.actions.personal(place, true);
  await tick();
  const b = { ...place, id: 'place-b' };
  await s.actions.personal(b, true);
  first.reject(new Error('offline'));
  await a;
  assert.deepEqual(
    savedItems(s.client).map((i) => i.location.id),
    ['place-b'],
  );
  s.client.clear();
});
test('unsave keeps the anywhere check when a joined Bucket still contains it', async () => {
  const s = setup();
  s.client.setQueryData(placeKeys.state(place.id), {
    personal: true,
    buckets: ['trip'],
    saved: true,
    pending: false,
  });
  await s.actions.personal({ ...place, savedByMe: true }, false);
  assert.equal(s.client.getQueryData(placeKeys.state(place.id)).saved, true);
  assert.equal(savedItems(s.client).length, 0);
  s.client.clear();
});
test('server flag preserves Bucket state even before saved-in is live', async () => {
  const s = setup(
    async () => {},
    async () => true,
  );
  await s.actions.personal({ ...place, savedByMe: true }, false);
  assert.equal(s.client.getQueryData(placeKeys.state(place.id)).saved, true);
  s.client.clear();
});
test('remove offers Undo which re-saves exactly once', async () => {
  let calls = 0;
  const s = setup(async () => {
    calls++;
  });
  await s.actions.personal(place, true);
  await s.actions.personal(place, false, true);
  assert.equal(savedItems(s.client).length, 0);
  s.undo();
  await tick();
  assert.equal(savedItems(s.client).length, 1);
  assert.equal(calls, 3);
  s.client.clear();
});
test('failed removal restores the original savedAt', async () => {
  const s = setup(async () => {
    throw new Error('offline');
  });
  s.client.setQueryData(placeKeys.saved, {
    pages: [
      {
        items: [
          { location: { ...place, savedByMe: true }, savedAt: '2020-01-01' },
        ],
        nextCursor: null,
      },
    ],
    pageParams: [null],
  });
  await s.actions.personal(place, false, true);
  assert.equal(savedItems(s.client)[0].savedAt, '2020-01-01');
  s.undo();
  assert.equal(s.failures(), 1);
  s.client.clear();
});
test('custom pins never send a save request', async () => {
  let calls = 0;
  const s = setup(async () => {
    calls++;
  });
  assert.equal(
    await s.actions.personal({ ...place, provider: 'custom' }, true),
    false,
  );
  assert.equal(calls, 0);
  s.client.clear();
});
test('an in-flight save cannot repopulate the cache after sign-out', async () => {
  const request = deferred();
  const s = setup(() => request.promise);
  const operation = s.actions.personal(place, true);
  await tick();
  s.client.clear();
  request.resolve();
  await operation;
  assert.equal(s.client.getQueryCache().getAll().length, 0);
});
test('Bucket removal is allowed only for the adder or owner', () => {
  const item = { addedBy: { id: 'other' } };
  assert.equal(canRemoveBucket(item, 'me', false), false);
  assert.equal(canRemoveBucket(item, 'other', false), true);
  assert.equal(canRemoveBucket(item, 'me', true), true);
});
test('sheet loads all Planning pages and rejects a repeating cursor', async () => {
  const calls = [];
  assert.deepEqual(
    await allPages(async (cursor) => {
      calls.push(cursor);
      return cursor
        ? { items: [2], nextCursor: null }
        : { items: [1], nextCursor: 'next' };
    }),
    [1, 2],
  );
  assert.deepEqual(calls, [null, 'next']);
  await assert.rejects(
    allPages(async () => ({ items: [], nextCursor: 'same' })),
    /Repeated/,
  );
});
test('aborted sheet loads do not request another page', async () => {
  const control = new AbortController();
  let calls = 0;
  await assert.rejects(
    allPages(async () => {
      calls++;
      control.abort();
      return { items: [], nextCursor: 'next' };
    }, control.signal),
  );
  assert.equal(calls, 1);
});

const { createBucketSaveAction } =
  await import('../src/lib/places/bucket-save.ts');
function bucketSetup(api) {
  const s = setup();
  s.client.setQueryData(placeKeys.state(place.id), {
    personal: false,
    buckets: [],
    saved: false,
    pending: false,
  });
  return { ...s, toggle: createBucketSaveAction(s.client, 'me', api) };
}
test('Bucket add is optimistic and rolls back on a network failure', async () => {
  const request = deferred();
  const s = bucketSetup({
    items: async () => [],
    add: () => request.promise,
    remove: async () => {},
  });
  const result = s.toggle(place, 'trip', false);
  await tick();
  assert.equal(s.client.getQueryData(placeKeys.state(place.id)).saved, true);
  request.reject(new Error('offline'));
  assert.match(await result, /Couldn't/);
  assert.equal(s.client.getQueryData(placeKeys.state(place.id)).saved, false);
  assert.deepEqual(
    s.client.getQueryData(placeKeys.state(place.id)).buckets,
    [],
  );
  s.client.clear();
});
test('adding to a full Bucket says it is full and rolls back', async () => {
  const { ApiError } = await import('../src/api/client.ts');
  const s = bucketSetup({
    items: async () => [],
    add: async () => {
      throw new ApiError(409, 'A bucket holds up to 200 places');
    },
    remove: async () => {},
  });
  assert.match(await s.toggle(place, 'trip', false), /^This bucket is full\. It holds up to 200 places/);
  assert.equal(s.client.getQueryData(placeKeys.state(place.id)).saved, false);
  s.client.clear();
});
test('adding a place already in the Bucket (a member added it first) is a success, not "full"', async () => {
  const s = bucketSetup({
    items: async () => [],
    // The API returns the existing item with 200
    add: async () => ({ id: 'item', location: place, addedBy: { id: 'maya' } }),
    remove: async () => {},
  });
  assert.equal(await s.toggle(place, 'trip', false), null);
  assert.deepEqual(s.client.getQueryData(placeKeys.state(place.id)).buckets, ['trip']);
  s.client.clear();
});
test('collaborator cannot remove another member’s place; the owner can', async () => {
  let removes = 0;
  const s = bucketSetup({
    items: async () => [
      { id: 'item', location: place, addedBy: { id: 'other' } },
    ],
    add: async () => {},
    remove: async () => {
      removes++;
    },
  });
  s.client.setQueryData(placeKeys.state(place.id), {
    personal: false,
    buckets: ['trip'],
    saved: true,
    pending: false,
  });
  assert.match(await s.toggle(place, 'trip', false), /Only/);
  assert.equal(removes, 0);
  assert.equal(s.client.getQueryData(placeKeys.state(place.id)).saved, true);
  assert.equal(await s.toggle(place, 'trip', true), null);
  assert.equal(removes, 1);
  assert.equal(s.client.getQueryData(placeKeys.state(place.id)).saved, false);
  s.client.clear();
});
test('removing one Bucket keeps the check for another Bucket or My places', async () => {
  const s = bucketSetup({
    items: async () => [],
    add: async () => {},
    remove: async () => {},
  });
  s.client.setQueryData(placeKeys.state(place.id), {
    personal: true,
    buckets: ['one', 'two'],
    saved: true,
    pending: false,
  });
  await s.toggle(place, 'one', true);
  assert.deepEqual(s.client.getQueryData(placeKeys.state(place.id)).buckets, [
    'two',
  ]);
  await s.toggle(place, 'two', true);
  assert.equal(s.client.getQueryData(placeKeys.state(place.id)).saved, true);
  s.client.clear();
});
test('Bucket completion cannot write into a cleared account cache', async () => {
  const request = deferred();
  const s = bucketSetup({
    items: async () => [],
    add: () => request.promise,
    remove: async () => {},
  });
  const result = s.toggle(place, 'trip', false);
  await tick();
  s.client.clear();
  request.resolve();
  await result;
  assert.equal(s.client.getQueryCache().getAll().length, 0);
});

test('personal endpoints are live in auto mode and send the expected methods and paging', async () => {
  const { savePlace, unsavePlace, listSavedPlaces } =
    await import('../src/api/places.ts');
  const originalFetch = globalThis.fetch;
  const originalMode = process.env.EXPO_PUBLIC_API_MOCKS;
  process.env.EXPO_PUBLIC_API_MOCKS = 'auto';
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({ url: String(url), method: options?.method });
    return new Response(
      JSON.stringify(
        String(url).includes('/me/saved/places')
          ? { items: [], nextCursor: null }
          : { saved: true },
      ),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  };
  try {
    await savePlace('place-a');
    await unsavePlace('place-a');
    await listSavedPlaces('cursor-a');
    assert.equal(calls[0].method, 'POST');
    assert.match(calls[0].url, /\/locations\/place-a\/save$/);
    assert.equal(calls[1].method, 'DELETE');
    assert.equal(new URL(calls[2].url).searchParams.get('cursor'), 'cursor-a');
    assert.equal(new URL(calls[2].url).searchParams.get('limit'), '20');
  } finally {
    globalThis.fetch = originalFetch;
    if (originalMode === undefined) delete process.env.EXPO_PUBLIC_API_MOCKS;
    else process.env.EXPO_PUBLIC_API_MOCKS = originalMode;
  }
});
test('auto sheet asks saved-in now that the Bucket backend is live', async () => {
  const { loadSaveSheet } = await import('../src/lib/places/sheet-state.ts');
  const originalFetch = globalThis.fetch;
  const originalMode = process.env.EXPO_PUBLIC_API_MOCKS;
  process.env.EXPO_PUBLIC_API_MOCKS = 'auto';
  const calls = [];
  globalThis.fetch = async (url) => {
    const path = new URL(url).pathname;
    calls.push(path);
    const data = path.endsWith('/saved-in')
      ? { savedByMe: true, trips: [{ id: 'trip', title: 'Lisbon', inBucket: true }] }
      : path === '/api/me/saved/places'
        ? {
            items: [{ location: place, savedAt: '2020-01-01' }],
            nextCursor: null,
          }
        : {
            items: [{ id: 'trip', title: 'Lisbon', myRole: 'owner' }],
            nextCursor: null,
          };
    return new Response(JSON.stringify(data), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };
  try {
    const state = await loadSaveSheet(place.id);
    assert.equal(state.savedIn.savedByMe, true);
    assert.equal(state.trips.length, 1);
    assert.equal(state.bucketsAvailable, true);
    assert.deepEqual(state.savedIn.trips, [{ id: 'trip', title: 'Lisbon', inBucket: true }]);
    assert.equal(
      calls.some((path) => path.includes('saved-in')),
      true,
    );
  } finally {
    globalThis.fetch = originalFetch;
    if (originalMode === undefined) delete process.env.EXPO_PUBLIC_API_MOCKS;
    else process.env.EXPO_PUBLIC_API_MOCKS = originalMode;
  }
});

test('clearing the account while cancelling old queries prevents the write', async () => {
  const s = setup();
  const cancellation = deferred();
  let calls = 0;
  s.client.cancelQueries = () => cancellation.promise;
  const actions = createPlaceSaveActions(
    s.client,
    {
      save: async () => {
        calls++;
      },
      unsave: async () => {},
    },
    { failure: () => {}, removed: () => {} },
  );
  const operation = actions.personal(place, true);
  s.client.clear();
  cancellation.resolve();
  await operation;
  assert.equal(calls, 0);
  assert.equal(s.client.getQueryCache().getAll().length, 0);
});
test('Undo still works after reopening save options but not after sign-out', async () => {
  let calls = 0;
  const s = setup(async () => {
    calls++;
  });
  await s.actions.personal(place, true);
  await s.actions.personal(place, false, true);
  s.client.setQueryData(placeKeys.state(place.id), {
    personal: false,
    buckets: [],
    saved: false,
    pending: false,
  });
  s.undo();
  await tick();
  assert.equal(savedItems(s.client).length, 1);
  await s.actions.personal(place, false, true);
  s.client.clear();
  const before = calls;
  s.undo();
  await tick();
  assert.equal(calls, before);
});

test('failed removal restores the original order, including older pages', async () => {
  const s = setup(async () => {
    throw new Error('offline');
  });
  const newer = { ...place, id: 'newer' };
  s.client.setQueryData(placeKeys.saved, {
    pages: [
      {
        items: [{ location: newer, savedAt: '2025-01-01' }],
        nextCursor: 'next',
      },
      { items: [{ location: place, savedAt: '2020-01-01' }], nextCursor: null },
    ],
    pageParams: [null, 'next'],
  });
  await s.actions.personal(place, false);
  assert.deepEqual(
    savedItems(s.client).map((item) => item.location.id),
    ['newer', place.id],
  );
  s.client.clear();
});

test('a trip created after opening the sheet can receive a place in mock mode', async () => {
  const originalMode = process.env.EXPO_PUBLIC_API_MOCKS;
  process.env.EXPO_PUBLIC_API_MOCKS = 'all';
  try {
    const { loadSaveSheet } = await import('../src/lib/places/sheet-state.ts');
    const { MOCK_PLACES } = await import('../src/api/places.ts');
    const { createTrip } = await import('../src/api/trips.ts');
    const { addToBucket, getPlaceSavedIn } =
      await import('../src/api/bucket.ts');
    const location = MOCK_PLACES.lxFactory;
    await loadSaveSheet(location.id);
    const trip = await createTrip({
      title: 'New saved-place trip',
      destination: 'Lisbon',
      startDate: '2027-01-01',
      endDate: '2027-01-03',
    });
    const state = await loadSaveSheet(location.id);
    assert.ok(state.trips.some((row) => row.id === trip.id));
    await addToBucket(trip.id, { locationId: location.id });
    assert.equal(
      (await getPlaceSavedIn(location.id)).trips.find(
        (row) => row.id === trip.id,
      ).inBucket,
      true,
    );
  } finally {
    if (originalMode === undefined) delete process.env.EXPO_PUBLIC_API_MOCKS;
    else process.env.EXPO_PUBLIC_API_MOCKS = originalMode;
  }
});


test('Bucket count updates without reopening and rolls back failed adds and removals', async () => {
  let request = deferred();
  const s = bucketSetup({
    items: async () => [{ id: 'item', addedBy: { id: 'me' }, location: place }],
    add: () => request.promise,
    remove: () => request.promise,
  });
  s.client.setQueryData(placeKeys.sheet(place.id), {
    trips: [{ id: 'trip', bucketCount: 0 }],
    savedIn: { savedByMe: false, trips: [{ id: 'trip', inBucket: false }] },
    bucketsAvailable: true,
  });
  const count = () => s.client.getQueryData(placeKeys.sheet(place.id)).trips[0].bucketCount;
  let result = s.toggle(place, 'trip', true);
  await tick();
  assert.equal(count(), 1);
  request.reject(new Error('offline'));
  await result;
  assert.equal(count(), 0);

  request = deferred();
  result = s.toggle(place, 'trip', true);
  await tick();
  assert.equal(count(), 1);
  request.resolve();
  assert.equal(await result, null);
  assert.equal(count(), 1);

  request = deferred();
  result = s.toggle(place, 'trip', true);
  await tick();
  assert.equal(count(), 0);
  request.reject(new Error('offline'));
  await result;
  assert.equal(count(), 1);

  request = deferred();
  result = s.toggle(place, 'trip', true);
  await tick();
  assert.equal(count(), 0);
  request.resolve();
  assert.equal(await result, null);
  assert.equal(count(), 0);
  s.client.clear();
});

test('Saved, map pins and map detail share identity, ratings and refreshed save state', async () => {
  const originalMode = process.env.EXPO_PUBLIC_API_MOCKS;
  process.env.EXPO_PUBLIC_API_MOCKS = 'all';
  try {
    const { MOCK_PLACES, savePlace, unsavePlace, listSavedPlaces } = await import('../src/api/places.ts');
    const { getLocationDetail, getMapPins, lookupPlace } = await import('../src/api/map.ts');
    const filters = { audience: 'everyone', category: null };
    const bounds = { north: 39, south: 38, west: -10, east: -8 };
    const saved = await listSavedPlaces(null);
    const { mockIsPlaceSavedAnywhere } = await import('../src/api/bucket.ts');
    for (const location of [MOCK_PLACES.timeOut, MOCK_PLACES.lello, MOCK_PLACES.lxFactory]) {
      const detail = await getLocationDetail(location.id, filters);
      assert.equal(detail.id, location.id);
      assert.equal(detail.providerPlaceId, location.providerPlaceId);
      assert.deepEqual(detail.rating, location.rating);
      assert.ok(detail.postCount > 0);
      assert.equal(detail.savedByMe, mockIsPlaceSavedAnywhere(location.id));
      if (saved.items.some(item => item.location.id === location.id)) assert.equal(detail.savedByMe, true);
      const lookup = await lookupPlace(location.providerPlaceId, filters);
      assert.equal(lookup.id, location.id);
    }
    // Not in a bucket, so unsaving it clears savedByMe
    const location = MOCK_PLACES.castelo;
    const pins = async () => (await getMapPins(bounds, filters)).pins;
    const pin = async () => (await pins()).find(pin => pin.kind === 'place' && pin.location.id === location.id);
    await savePlace(location.id);
    assert.equal((await pin()).location.savedByMe, true);
    await unsavePlace(location.id);
    assert.equal((await getLocationDetail(location.id, filters)).savedByMe, false);
    assert.equal((await pin()).location.savedByMe, false);
    await savePlace(location.id);
    assert.equal((await lookupPlace(location.providerPlaceId, filters)).savedByMe, true);
  } finally {
    if (originalMode === undefined) delete process.env.EXPO_PUBLIC_API_MOCKS;
    else process.env.EXPO_PUBLIC_API_MOCKS = originalMode;
  }
});

test('trip, Bucket and place picker fixtures reuse known place IDs', async () => {
  const { mockLocation, mockResolveLocation } = await import('../src/api/mock-backend.ts');
  const { mockLocations } = await import('../src/lib/places/mock-locations.ts');
  const { MOCK_PLACES } = await import('../src/api/places.ts');
  const { mockIsPlaceSavedAnywhere } = await import('../src/api/bucket.ts');
  assert.equal(mockIsPlaceSavedAnywhere(MOCK_PLACES.graca.id), true);
  for (const location of mockLocations) {
    const tripPlace = mockLocation(location.name, location.city, location.latitude, location.longitude);
    const picked = await mockResolveLocation({ kind: 'place', placeId: location.providerPlaceId });
    assert.equal(tripPlace.id, location.id);
    assert.equal(picked.location.id, location.id);
    assert.equal(picked.location.providerPlaceId, location.providerPlaceId);
  }
  const custom = await mockResolveLocation({ kind: 'pin', name: MOCK_PLACES.timeOut.name, latitude: 38.7, longitude: -9.1 });
  assert.equal(custom.location.provider, 'custom');
  assert.notEqual(custom.location.id, MOCK_PLACES.timeOut.id);
});

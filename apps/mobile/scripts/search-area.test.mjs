// Where place search looks (LOC-4 #217), and which suggestions are already
// Yuji places
import test from 'node:test';
import assert from 'node:assert/strict';

import { areaKey } from '../src/api/locations.ts';
import { areaForDestination, chooseSearchArea, CITY_RADIUS_KM } from '../src/lib/search-area.ts';
import { worldPlacesNotOnYuji } from '../src/lib/search/world-places.ts';

const trip = { id: 'trip-1', destination: 'Portugal' };
const lisbon = { latitude: 38.72, longitude: -9.14 };
const never = () => Promise.reject(new Error('not called'));

test('a country destination searches the whole country, a city a circle around it', () => {
  assert.deepEqual(areaForDestination({ ...lisbon, featureType: 'country', countryCode: 'PT' }), {
    kind: 'country',
    countryCode: 'PT',
  });
  assert.deepEqual(areaForDestination({ ...lisbon, featureType: 'place', countryCode: 'PT' }), {
    kind: 'circle',
    ...lisbon,
    radiusKm: CITY_RADIUS_KM,
  });
  assert.equal(areaForDestination({ ...lisbon, featureType: 'region', countryCode: 'PT' }).radiusKm, 250);
});

test('the destination comes first, then the latest post, then the device', async () => {
  const device = () => Promise.resolve({ latitude: 1, longitude: 2 });
  const fromDestination = await chooseSearchArea(trip, {
    geocode: () => Promise.resolve({ ...lisbon, featureType: 'country', countryCode: 'PT' }),
    tripPosts: never,
    devicePosition: device,
  });
  assert.equal(fromDestination.kind, 'country');

  const fromPost = await chooseSearchArea(trip, {
    geocode: () => Promise.resolve(null),
    tripPosts: () =>
      Promise.resolve([{ visitedOn: '2026-06-01', createdAt: 'a', location: { latitude: 41.15, longitude: -8.61 } }]),
    devicePosition: device,
  });
  assert.deepEqual(fromPost, { kind: 'circle', latitude: 41.15, longitude: -8.61, radiusKm: CITY_RADIUS_KM });

  const fromDevice = await chooseSearchArea(trip, {
    geocode: never,
    tripPosts: () => Promise.resolve([]),
    devicePosition: device,
  });
  assert.deepEqual(fromDevice, { kind: 'circle', latitude: 1, longitude: 2, radiusKm: CITY_RADIUS_KM });
});

test('without a trip or location there is no area', async () => {
  assert.equal(await chooseSearchArea(null, { geocode: never, tripPosts: never, devicePosition: () => Promise.resolve(null) }), null);
});

test('area keys are stable to about 100 m', () => {
  assert.equal(areaKey(null), 'anywhere');
  assert.equal(
    areaKey({ kind: 'box', bounds: { west: -9.20001, south: 38.7, east: -9.1, north: 38.8 } }),
    'box:-9.200,38.700,-9.100,38.800',
  );
  assert.equal(areaKey({ kind: 'country', countryCode: 'PT' }), 'country:PT');
});

test('a suggestion with the same name within 200 m is already a Yuji place', () => {
  const suggestion = (name, latitude, longitude) => ({
    placeId: name, name, description: null, featureType: 'poi', latitude, longitude, category: null,
  });
  const app = [{ provider: 'geoapify', name: 'Pastéis de Belém', latitude: 38.697464, longitude: -9.203213 }];
  const result = worldPlacesNotOnYuji(
    [
      suggestion('Pasteis de Belem', 38.6975, -9.2033),
      suggestion('Pastéis de Belém', 38.72, -9.14),
      suggestion('Belém Tower', 38.6916, -9.216),
    ],
    app,
  );
  assert.deepEqual(result.map((s) => [s.name, s.latitude]), [['Pastéis de Belém', 38.72], ['Belém Tower', 38.6916]]);
  // A Google suggestion has no coordinates: it matches its row by place ID
  const google = { placeId: 'ChIJ_belem', name: 'Pastéis de Belém', description: null, featureType: 'poi', latitude: null, longitude: null, category: null };
  assert.equal(worldPlacesNotOnYuji([google], [{ ...app[0], provider: 'google', providerPlaceId: 'ChIJ_belem' }]).length, 0);
  assert.equal(worldPlacesNotOnYuji([google], [{ ...app[0], provider: 'google', providerPlaceId: 'ChIJ_other' }]).length, 1);
  // A dropped pin never hides a place from search
  assert.equal(worldPlacesNotOnYuji([suggestion('Pastéis de Belém', 38.697464, -9.203213)], [{ ...app[0], provider: 'custom' }]).length, 1);
});

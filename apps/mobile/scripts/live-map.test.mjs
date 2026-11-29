import test from 'node:test';
import assert from 'node:assert/strict';

const {
  aroundSubtitle,
  aroundTitle,
  audienceLabel,
  categoryFromMapbox,
  fitRegion,
  mostCommonCity,
  pinsExtent,
  placeSubtitle,
  ratingLine,
  regionForBounds,
  regionToBounds,
  roundBounds,
  travelerChipLabel,
  travelerEmptyCopy,
  wrapLongitude,
} = await import('../src/lib/map/live-map.ts');
const { decodeComposerPlace, encodeComposerPlace, previewLocation } = await import('../src/lib/composer-place.ts');

const place = (city, postCount = 1, extra = {}) => ({
  kind: 'place',
  location: { id: `${city}-${Math.random()}`, provider: 'mapbox', city, category: null, address: null, ...extra },
  postCount,
  rating: null,
});
const cluster = { kind: 'cluster', id: '9:1:1', latitude: 0, longitude: 0, locationCount: 5, postCount: 9, rating: null, bounds: {} };

test('the menu calls everyone Global', () => {
  assert.equal(audienceLabel('everyone'), 'Global');
  assert.equal(audienceLabel('friends'), 'Friends');
  assert.equal(audienceLabel('me'), 'Me');
});

test('a region becomes the box the pins endpoint takes', () => {
  assert.deepEqual(regionToBounds({ latitude: 38.7, longitude: -9.1, latitudeDelta: 0.2, longitudeDelta: 0.4 }), {
    north: 38.800000000000004,
    south: 38.6,
    west: -9.299999999999999,
    east: -8.9,
  });
  // Across the antimeridian, west > east
  const pacific = regionToBounds({ latitude: 0, longitude: 179, latitudeDelta: 4, longitudeDelta: 6 });
  assert.equal(pacific.west, 176);
  assert.equal(pacific.east, -178);
  // A whole globe wide, and latitudes clamp
  assert.deepEqual(regionToBounds({ latitude: 20, longitude: 0, latitudeDelta: 200, longitudeDelta: 360 }), {
    north: 90,
    south: -80,
    east: 180,
    west: -180,
  });
  assert.equal(wrapLongitude(181), -179);
  assert.equal(wrapLongitude(180), 180);
});

test('nearby viewports round to the same request', () => {
  const a = roundBounds(regionToBounds({ latitude: 38.71, longitude: -9.14, latitudeDelta: 0.05, longitudeDelta: 0.03 }));
  const b = roundBounds(regionToBounds({ latitude: 38.7102, longitude: -9.1401, latitudeDelta: 0.05, longitudeDelta: 0.03 }));
  assert.deepEqual(a, b);
  // Rounding only ever grows the box
  assert.ok(a.north >= 38.735 && a.south <= 38.685 && a.west <= -9.155 && a.east >= -9.125);
  // Never past the poles or the world
  const world = roundBounds({ north: 89, south: -89, west: -179.5, east: 179.5 });
  assert.deepEqual(world, { north: 90, south: -90, west: -180, east: 180 });
});

test('a cluster zooms to its bounds, across the antimeridian too', () => {
  const r = regionForBounds({ north: 2, south: 0, west: 178, east: -178 }, 1);
  assert.equal(r.latitude, 1);
  assert.equal(r.longitude, 180);
  assert.equal(r.longitudeDelta, 4);
});

test('the Around card names the most common city, or says here', () => {
  assert.equal(mostCommonCity([place('Lisbon'), place('Porto', 9), place('Lisbon')]), 'Lisbon');
  // A tie goes to more posts
  assert.equal(mostCommonCity([place('Lisbon', 1), place('Porto', 3)]), 'Porto');
  assert.equal(aroundTitle([place('Lisbon')]), 'Around Lisbon');
  assert.equal(aroundTitle([cluster, place(null)]), 'Around here');
});

test('the Around card counts logs, or places in a category', () => {
  const totals = { locationCount: 3, postCount: 15 };
  assert.equal(aroundSubtitle('friends', null, totals), '15 travel logs from friends');
  assert.equal(aroundSubtitle('everyone', null, { locationCount: 1, postCount: 1 }), '1 travel log from travelers');
  assert.equal(aroundSubtitle('friends', 'food', totals), '3 food places from friends');
  assert.equal(aroundSubtitle('me', 'activities', { locationCount: 1, postCount: 2 }), '1 activity from you');
  assert.equal(aroundSubtitle('me', null, { locationCount: 0, postCount: 0 }), 'You haven’t logged anything here yet');
  assert.equal(aroundSubtitle('friends', 'hotels', { locationCount: 0, postCount: 0 }), 'No hotels from friends here yet');
  assert.equal(aroundSubtitle('everyone', null, { locationCount: 900, postCount: 1250 }), '1.3k travel logs from travelers');
});

test("one traveler's map counts their posts (MAP-4)", () => {
  const maya = { name: 'Maya' };
  assert.equal(aroundSubtitle(maya, null, { locationCount: 3, postCount: 8 }), '8 posts from Maya');
  assert.equal(aroundSubtitle(maya, null, { locationCount: 1, postCount: 1 }), '1 post from Maya');
  assert.equal(aroundSubtitle(maya, 'food', { locationCount: 2, postCount: 5 }), '2 food places from Maya');
  assert.equal(aroundSubtitle(maya, null, { locationCount: 0, postCount: 0 }), 'No posts from Maya here yet');
  assert.equal(travelerChipLabel('Maya', false), 'Showing Maya’s places');
  assert.equal(travelerChipLabel('Maya', true), 'Showing your places');
  assert.deepEqual(travelerEmptyCopy('Maya', false), {
    title: 'Maya hasn’t posted any places yet',
    body: 'Places show up here once Maya posts from them.',
  });
  assert.equal(travelerEmptyCopy('Maya', true).title, 'You haven’t posted any places yet');
});

test("a traveler's extent covers their places and clusters", () => {
  assert.equal(pinsExtent([]), null);
  const at = (latitude, longitude) => ({ kind: 'place', location: { latitude, longitude }, postCount: 1, rating: null });
  assert.deepEqual(pinsExtent([at(35.0, 135.7), at(34.9, 135.8)]), { north: 35.0, south: 34.9, east: 135.8, west: 135.7 });
  const cluster = { kind: 'cluster', bounds: { north: 39, south: 38, east: -9, west: -10 } };
  assert.deepEqual(pinsExtent([at(35, 135), cluster]), { north: 39, south: 35, east: 135, west: -10 });
  // A cluster across the antimeridian stays whole and the box wraps
  const fiji = { kind: 'cluster', bounds: { north: -16, south: -19, east: -178, west: 177 } };
  assert.deepEqual(pinsExtent([at(35, 135), fiji]), { north: 35, south: -19, east: -178, west: 135 });
  assert.deepEqual(pinsExtent([fiji]), fiji.bounds);
  assert.deepEqual(pinsExtent([at(0, -179.5), at(0, 179), fiji]), { north: 0, south: -19, east: 180, west: -180 });
});

test('a traveler with no profile loaded still gets empty copy', () => {
  assert.equal(travelerEmptyCopy(null, false).title, 'No places posted yet');
  assert.equal(travelerEmptyCopy(null, true).title, 'You haven’t posted any places yet');
});

test('fitting one place zooms to a neighborhood, not a building', () => {
  const one = fitRegion({ north: 35, south: 35, east: 135, west: 135 });
  assert.equal(one.latitude, 35);
  assert.equal(one.longitude, 135);
  assert.ok(one.latitudeDelta >= 0.03 && one.longitudeDelta >= 0.03);
  const city = fitRegion({ north: 35.1, south: 34.9, east: 135.8, west: 135.6 });
  assert.ok(Math.abs(city.latitudeDelta - 0.32) < 1e-9);
  const world = fitRegion({ north: 80, south: -80, east: 179, west: -179 });
  assert.ok(world.latitudeDelta <= 170 && world.longitudeDelta <= 360);
});

test('the rating line says friend ratings only for Friends', () => {
  assert.equal(ratingLine('friends', { average: 4.6, count: 12 }), '4.6 · 12 friend ratings');
  assert.equal(ratingLine('everyone', { average: 4, count: 1 }), '4.0 · 1 rating');
  assert.equal(ratingLine('me', { average: 5, count: 2 }), '5.0 · 2 ratings');
});

test('a place subtitle: dropped pin, category and city, or the address', () => {
  assert.equal(placeSubtitle({ provider: 'custom', category: 'food', city: 'Lisbon', address: null }), 'Dropped pin');
  assert.equal(placeSubtitle({ provider: 'mapbox', category: 'food', city: 'Lisbon', address: 'Rua 1' }), 'Food · Lisbon');
  assert.equal(placeSubtitle({ provider: 'mapbox', category: null, city: 'Lisbon', address: 'Rua 1' }), 'Rua 1');
});

test("Mapbox's POI categories map to the app's four", () => {
  assert.equal(categoryFromMapbox(['cafe', 'coffee', 'food_and_drink']), 'food');
  assert.equal(categoryFromMapbox(['lodging']), 'hotels');
  assert.equal(categoryFromMapbox(['sports', 'stadium']), 'activities');
  assert.equal(categoryFromMapbox(['museum']), 'sightseeing');
  assert.equal(categoryFromMapbox(['office']), null);
  assert.equal(categoryFromMapbox(undefined), null);
});

test('Log a visit hands the composer a place, and only ours', () => {
  const newPlace = { kind: 'mapbox', mapboxId: 'dXJu', name: 'Oceanário', latitude: 38.76, longitude: -9.09, city: 'Lisbon' };
  const decoded = decodeComposerPlace(encodeComposerPlace({ kind: 'new', place: newPlace }));
  assert.deepEqual(decoded, { kind: 'new', place: newPlace });

  // Shown in the field before it's stored: no id yet
  const preview = previewLocation(newPlace);
  assert.equal(preview.kind, 'mapbox');
  assert.equal(preview.location.id, '');
  assert.equal(preview.location.name, 'Oceanário');

  assert.equal(decodeComposerPlace(undefined), null);
  assert.equal(decodeComposerPlace('not json'), null);
  assert.equal(decodeComposerPlace(['a', 'b']), null);
  // A custom name never comes from the map
  assert.equal(decodeComposerPlace(JSON.stringify({ kind: 'picked', location: { kind: 'custom', name: 'x' } })), null);
});

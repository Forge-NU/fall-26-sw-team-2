import assert from 'node:assert/strict';
import test from 'node:test';
import { mockSearchPlaces } from '../src/api/mock-backend.ts';

test('mock suggestions return each place once, areas or points of interest', async () => {
  const pois = await mockSearchPlaces('Lisbon');
  assert.equal(new Set(pois.map((place) => place.placeId)).size, pois.length);
  assert.ok(pois.length > 0);
  assert.ok(pois.every((place) => place.featureType === 'poi'));

  const areas = await mockSearchPlaces('Lisbon', 'area');
  assert.equal(areas.filter((place) => place.placeId === 'mock.lisbon').length, 1);
  assert.ok(areas.every((place) => place.featureType !== 'poi'));
});

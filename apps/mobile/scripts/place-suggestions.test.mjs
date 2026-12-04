import assert from 'node:assert/strict';
import test from 'node:test';
import { mockSearchPlaces } from '../src/api/mock-backend.ts';

test('mock suggestions return each Mapbox place once and preserve type filters', async () => {
  const suggestions = await mockSearchPlaces('Lisbon');
  assert.equal(suggestions.filter(place => place.mapboxId === 'mock.lisbon').length, 1);
  assert.equal(new Set(suggestions.map(place => place.mapboxId)).size, suggestions.length);
  for (const type of ['place', 'poi']) {
    const filtered = await mockSearchPlaces('Lisbon', [type]);
    assert.ok(filtered.some(place => place.mapboxId === 'mock.lisbon'));
    assert.ok(filtered.every(place => (place.featureType ?? 'poi') === type));
  }
});

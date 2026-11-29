import test from 'node:test';
import assert from 'node:assert/strict';
import { regionFor } from '../src/lib/map-zoom.ts';

// A portrait iPhone (390 x 844 points)
const PHONE_ASPECT = 390 / 844;

test('regionFor keeps the latitude span and sizes longitude to the screen', () => {
  const equator = regionFor({ latitude: 0, longitude: 10 }, 20, PHONE_ASPECT);
  assert.equal(equator.latitude, 0);
  assert.equal(equator.longitude, 10);
  assert.equal(equator.latitudeDelta, 20);
  assert.ok(Math.abs(equator.longitudeDelta - 20 * PHONE_ASPECT) < 1e-9);

  // Further from the equator a degree of latitude is taller on screen, so more longitude fits
  const north = regionFor({ latitude: 60, longitude: 10 }, 20, PHONE_ASPECT);
  assert.ok(Math.abs(north.longitudeDelta - 2 * 20 * PHONE_ASPECT) < 1e-9);

  // Never asks for more than the whole globe
  assert.equal(regionFor({ latitude: 0, longitude: 0 }, 300, 2).longitudeDelta, 360);
});

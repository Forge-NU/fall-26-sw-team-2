import test from 'node:test';
import assert from 'node:assert/strict';
import { drawsGoogleMap } from '../src/lib/map-provider.ts';
import { googleMapsConfig } from '../app.config.ts';

// LOC-10 #265: Google places only ever on Google's map
test('iOS builds draw Google Maps; Expo Go, Android and web keep their default', () => {
  assert.equal(drawsGoogleMap({ os: 'ios', inExpoGo: false }), true);
  assert.equal(drawsGoogleMap({ os: 'ios', inExpoGo: true }), false);
  assert.equal(drawsGoogleMap({ os: 'android', inExpoGo: false }), false);
  assert.equal(drawsGoogleMap({ os: 'web', inExpoGo: false }), false);
});

const base = { name: 'Yuji', slug: 'yuji', plugins: ['expo-router'] };

test('the iOS key from the environment goes to the react-native-maps plugin', () => {
  const config = googleMapsConfig(base, { GOOGLE_MAPS_IOS_API_KEY: ' test-ios-key ' });
  assert.deepEqual(config.plugins, ['expo-router', ['react-native-maps', { iosGoogleMapsApiKey: 'test-ios-key' }]]);
  assert.equal(config.name, 'Yuji');
});

test('an EAS iOS build without the key fails instead of shipping a blank map', () => {
  assert.throws(
    () => googleMapsConfig(base, { EAS_BUILD: 'true', EAS_BUILD_PLATFORM: 'ios' }),
    /GOOGLE_MAPS_IOS_API_KEY/,
  );
  // Expo Go development (expo start) and Android builds don't need it
  assert.deepEqual(googleMapsConfig(base, {}).plugins, ['expo-router', ['react-native-maps', {}]]);
  assert.doesNotThrow(() => googleMapsConfig(base, { EAS_BUILD: 'true', EAS_BUILD_PLATFORM: 'android' }));
});

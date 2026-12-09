// Places from search (GET /api/places/autocomplete) that aren't already
// listed as Yuji places. A Google suggestion's placeId is the ID its
// locations row stores (LOC-6 #261), so those match by ID. A Geoapify
// suggestion's placeId isn't the OSM ID its row stores (the API only learns
// that from place details), so it counts as the same place when the name
// matches and it's within 200 m.
import type { LocationResponse, PlaceSuggestion } from 'shared-types';

const SAME_PLACE_METERS = 200;

const normalize = (name: string) =>
  name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();

// Equirectangular distance: plenty for 200 m
function meters(a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }): number {
  const rad = Math.PI / 180;
  const x = (b.longitude - a.longitude) * rad * Math.cos(((a.latitude + b.latitude) / 2) * rad);
  const y = (b.latitude - a.latitude) * rad;
  return Math.sqrt(x * x + y * y) * 6_371_000;
}

type AppPlace = Pick<LocationResponse, 'provider' | 'name' | 'latitude' | 'longitude'> &
  Partial<Pick<LocationResponse, 'providerPlaceId'>>;

export function isSamePlace(app: AppPlace, suggestion: PlaceSuggestion): boolean {
  if (app.provider === 'custom') return false;
  if (app.providerPlaceId && app.providerPlaceId === suggestion.placeId) return true;
  const { latitude, longitude } = suggestion;
  if (latitude === null || longitude === null || app.latitude === null || app.longitude === null) return false;
  return (
    normalize(app.name) === normalize(suggestion.name) &&
    meters({ latitude: app.latitude, longitude: app.longitude }, { latitude, longitude }) <= SAME_PLACE_METERS
  );
}

/** The suggestions that aren't one of `appPlaces` */
export function worldPlacesNotOnYuji(suggestions: PlaceSuggestion[], appPlaces: AppPlace[]): PlaceSuggestion[] {
  return suggestions.filter((s) => !appPlaces.some((p) => isSamePlace(p, s)));
}

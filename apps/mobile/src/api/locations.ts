import type {
  GeocodeResponse,
  LocationCategory,
  MapBounds,
  PlaceAutocompleteQuery,
  PlaceSearchScope,
  PlaceSuggestion,
  ProviderPlace,
  ResolveLocationRequest,
  ResolveLocationResponse,
} from 'shared-types';

import { apiGet, apiRequest } from '@/api/client';
import { withMock } from '@/api/mock';
import {
  mockGeocodePlace,
  mockPlaceDetails,
  mockResolveLocation,
  mockSearchPlaces,
} from '@/api/mock-backend';

// Place search goes through the API (LOC-4 #217), which calls Geoapify with
// its own key: the app holds no map provider key. Mocks only with
// EXPO_PUBLIC_API_MOCKS=all.

export type { ProviderPlace };

/**
 * Where a place search looks (LOC-4): the map's viewport, a circle around the
 * trip or the user, or a whole country. Without one, same-named places on
 * other continents can win.
 */
export type SearchArea =
  | { kind: 'box'; bounds: MapBounds }
  | { kind: 'circle'; latitude: number; longitude: number; radiusKm: number }
  | { kind: 'country'; countryCode: string };

export type PlaceSearchOptions = {
  /** 'area' for a trip's destination (cities, regions, countries); default 'poi' */
  scope?: PlaceSearchScope;
  /** Only this category (the map search's category chips) */
  category?: LocationCategory;
  area?: SearchArea | null;
  /** The Google autocomplete session this search is part of (LOC-6 #261) */
  sessionToken?: string;
};

function areaQuery(area: SearchArea | null | undefined): Partial<PlaceAutocompleteQuery> {
  if (!area) return {};
  switch (area.kind) {
    case 'box':
      return { ...area.bounds };
    case 'circle':
      return { latitude: area.latitude, longitude: area.longitude, radiusKm: area.radiusKm };
    case 'country':
      return { countryCode: area.countryCode };
  }
}

/** A stable string for a search area, for query keys */
export function areaKey(area: SearchArea | null | undefined): string {
  if (!area) return 'anywhere';
  switch (area.kind) {
    case 'box': {
      const { west, south, east, north } = area.bounds;
      return `box:${[west, south, east, north].map((n) => n.toFixed(3)).join(',')}`;
    }
    case 'circle':
      return `circle:${area.latitude.toFixed(3)},${area.longitude.toFixed(3)},${area.radiusKm}`;
    case 'country':
      return `country:${area.countryCode}`;
  }
}

export const searchPlaces = withMock({
  live: true,
  real: (query: string, options: PlaceSearchOptions = {}) =>
    apiGet<PlaceSuggestion[]>('/api/places/autocomplete', {
      q: query,
      ...(options.scope && { scope: options.scope }),
      ...(options.category && { category: options.category }),
      // Only points of interest come from Google; areas are Geoapify's
      ...(options.sessionToken && options.scope !== 'area' && { sessionToken: options.sessionToken }),
      ...areaQuery(options.area),
    }),
  mock: (query: string, options: PlaceSearchOptions = {}) => mockSearchPlaces(query, options.scope),
});

/** A tapped suggestion's details: its stable placeId, name, point and category */
export const getPlaceDetails = withMock({
  live: true,
  real: (placeId: string, sessionToken?: string) =>
    apiGet<ProviderPlace>('/api/places/details', { id: placeId, ...(sessionToken && { sessionToken }) }),
  mock: (placeId: string, _sessionToken?: string) => mockPlaceDetails(placeId),
});

/**
 * Places of one category in view that may not be on Yuji yet (MAP-3 #47).
 * At most 25. A box across the antimeridian gets none.
 */
export const searchPlacesInCategory = withMock({
  live: true,
  real: (category: LocationCategory, bounds: MapBounds, signal?: AbortSignal) =>
    bounds.west > bounds.east
      ? Promise.resolve([])
      : apiGet<ProviderPlace[]>('/api/places/category', { category, ...bounds }, { signal }),
  mock: async (_category: LocationCategory, _bounds: MapBounds, _signal?: AbortSignal): Promise<ProviderPlace[]> => [],
});

export type GeocodedPoint = NonNullable<GeocodeResponse['point']>;

// Where a trip's destination text is, to start the drop-a-pin map there when
// location permission is off (#94 LOC-2) and to scope place search. Only used
// to move the map or search, never stored. null if nothing matches.
export const geocodePlace = withMock({
  live: true,
  real: async (text: string): Promise<GeocodedPoint | null> =>
    (await apiGet<GeocodeResponse>('/api/places/geocode', { q: text })).point,
  mock: mockGeocodePlace,
});

/** The resolve body for a place: only its ID and category, the API looks up the rest */
export function placeResolveRequest(place: Pick<ProviderPlace, 'placeId' | 'category'>): ResolveLocationRequest {
  return { kind: 'place', placeId: place.placeId, ...(place.category && { category: place.category }) };
}

// LOC-1 (#62). A custom name comes back unchanged and isn't stored. A pin
// (LOC-2, #94) always comes back as a new locations row.
export const resolveLocation = withMock({
  live: true,
  real: (body: ResolveLocationRequest) =>
    apiRequest<ResolveLocationResponse>('POST', '/api/locations/resolve', body),
  mock: mockResolveLocation,
});

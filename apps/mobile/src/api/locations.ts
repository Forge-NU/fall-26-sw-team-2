import type {
  LocationCategory,
  MapBounds,
  PlaceSuggestion,
  ResolveLocationRequest,
  ResolveLocationResponse,
} from 'shared-types';

import { ApiError, apiRequest } from '@/api/client';
import { getMockMode, withMock } from '@/api/mock';
import { mockGeocodePlace, mockResolveLocation, mockRetrievePlace, mockSearchPlaces } from '@/api/mock-backend';
import type { LatLng } from '@/lib/pin-start';
import { categoryFromMapbox, MAPBOX_CATEGORY } from '@/lib/map/live-map';

/** A Mapbox place as POST /api/locations/resolve takes it, before it's on Yuji */
export type MapboxPlace = Extract<ResolveLocationRequest, { kind: 'mapbox' }>;

// Public token, bundled into the app. Search falls back to mock places without
// it, or when EXPO_PUBLIC_API_MOCKS=all.
const MAPBOX_TOKEN = process.env.EXPO_PUBLIC_MAPBOX_TOKEN;
const SEARCH_BOX_URL = 'https://api.mapbox.com/search/searchbox/v1';
const GEOCODE_URL = 'https://api.mapbox.com/search/geocode/v6';

export const canSearchMapbox = Boolean(MAPBOX_TOKEN) && getMockMode() !== 'all';

// Mapbox bills a search session as one /suggest run plus the /retrieve that ends it.
// Not security sensitive, so Math.random is fine.
export function newSearchSessionToken(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

async function mapboxGet<T>(path: string, params: Record<string, string>, base = SEARCH_BOX_URL): Promise<T> {
  const query = new URLSearchParams({ ...params, access_token: MAPBOX_TOKEN ?? '' });
  const response = await fetch(`${base}${path}?${query}`);
  if (!response.ok) {
    throw new ApiError(response.status, `Mapbox ${path} failed with ${response.status}`);
  }
  return (await response.json()) as T;
}

type SuggestResponse = {
  suggestions: {
    mapbox_id: string;
    name: string;
    feature_type?: string;
    place_formatted?: string;
    full_address?: string;
  }[];
};

// `types` limits results to those Mapbox feature types, e.g. New trip's
// cities, regions and countries (#163)
export async function searchPlaces(
  query: string,
  sessionToken: string,
  types?: readonly string[],
  /** A Mapbox canonical category id (MAPBOX_CATEGORY), for search's category chips */
  poiCategory?: string,
): Promise<PlaceSuggestion[]> {
  if (!canSearchMapbox) return mockSearchPlaces(query, types);
  const data = await mapboxGet<SuggestResponse>('/suggest', {
    q: query,
    session_token: sessionToken,
    limit: '8',
    language: 'en',
    ...(types && { types: types.join(',') }),
    ...(poiCategory && { poi_category: poiCategory }),
  });
  return data.suggestions.map((s) => ({
    mapboxId: s.mapbox_id,
    name: s.name,
    description: s.place_formatted ?? s.full_address ?? null,
    featureType: s.feature_type,
  }));
}

type RetrieveResponse = {
  features: {
    geometry: { coordinates: [number, number] };
    properties: {
      mapbox_id: string;
      name: string;
      full_address?: string;
      address?: string;
      poi_category_ids?: string[];
      context?: {
        place?: { name?: string };
        region?: { name?: string };
        country?: { country_code?: string };
      };
    };
  }[];
};

// Turns a tapped suggestion into the body /api/locations/resolve expects
export async function retrievePlace(mapboxId: string, sessionToken: string): Promise<ResolveLocationRequest> {
  if (!canSearchMapbox) return mockRetrievePlace(mapboxId);
  const data = await mapboxGet<RetrieveResponse>(`/retrieve/${encodeURIComponent(mapboxId)}`, {
    session_token: sessionToken,
  });
  const feature = data.features[0];
  if (!feature) throw new ApiError(404, 'Place not found');
  return toMapboxPlace(feature);
}

// A Search Box feature as a resolve body. The category is prefilled from
// Mapbox's POI categories (map.md "Categories"); first write wins on the API.
function toMapboxPlace({ properties: p, geometry }: RetrieveResponse['features'][number]): MapboxPlace {
  const category = categoryFromMapbox(p.poi_category_ids);
  return {
    kind: 'mapbox',
    mapboxId: p.mapbox_id,
    name: p.name,
    longitude: geometry.coordinates[0],
    latitude: geometry.coordinates[1],
    address: p.full_address ?? p.address ?? null,
    city: p.context?.place?.name ?? null,
    region: p.context?.region?.name ?? null,
    ...(p.context?.country?.country_code && { countryCode: p.context.country.country_code }),
    ...(category && { category }),
  };
}

/**
 * Mapbox places of one category in view, for places not yet on Yuji (MAP-3
 * #47). At most 25, Mapbox's limit. The box can't cross the antimeridian, so
 * that viewport gets none. No session token: Mapbox bills these per request.
 */
export async function searchMapboxCategory(
  category: LocationCategory,
  bounds: MapBounds,
  signal?: AbortSignal,
): Promise<MapboxPlace[]> {
  if (!canSearchMapbox || bounds.west > bounds.east) return [];
  const query = new URLSearchParams({
    access_token: MAPBOX_TOKEN ?? '',
    bbox: [bounds.west, bounds.south, bounds.east, bounds.north].join(','),
    limit: '25',
    language: 'en',
  });
  const response = await fetch(
    `${SEARCH_BOX_URL}/category/${encodeURIComponent(MAPBOX_CATEGORY[category])}?${query}`,
    { signal },
  );
  if (!response.ok) throw new ApiError(response.status, `Mapbox /category failed with ${response.status}`);
  const data = (await response.json()) as RetrieveResponse;
  // Found under this chip, so it takes the chip's category
  return data.features.map((feature) => ({ ...toMapboxPlace(feature), category }));
}

type GeocodeResponse = {
  features: { geometry: { coordinates: [number, number] } }[];
};

// Where a trip's destination text is, to start the drop-a-pin map there when
// location permission is off (#94 LOC-2). Temporary geocoding: the result is
// only used to move the map, never stored. null if nothing matches.
export async function geocodePlace(text: string): Promise<LatLng | null> {
  if (!canSearchMapbox) return mockGeocodePlace(text);
  const data = await mapboxGet<GeocodeResponse>(
    '/forward',
    { q: text, limit: '1', types: 'place,locality,region,country', language: 'en' },
    GEOCODE_URL,
  );
  const feature = data.features[0];
  if (!feature) return null;
  const [longitude, latitude] = feature.geometry.coordinates;
  return { latitude, longitude };
}

// LOC-1 (#62). A custom name comes back unchanged and isn't stored. A pin
// (LOC-2, #94) always comes back as a new locations row.
export const resolveLocation = withMock({
  live: true,
  real: (body: ResolveLocationRequest) =>
    apiRequest<ResolveLocationResponse>('POST', '/api/locations/resolve', body),
  mock: mockResolveLocation,
});

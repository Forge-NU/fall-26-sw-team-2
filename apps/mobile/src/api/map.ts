import type {
  LocationCategory,
  LocationDetailResponse,
  LocationPeopleResponse,
  LocationPeopleSort,
  LocationPhotosResponse,
  LocationRating,
  LocationResponse,
  MapAudience,
  MapBounds,
  MapFilterQuery,
  MapPin,
  MapPinsResponse,
} from 'shared-types';

import { mockLocations } from '@/lib/places/mock-locations';
import { mockIsPlaceSavedAnywhere } from '@/api/bucket';
import { mockFindPlace } from '@/api/places';
import { ApiError, apiGet } from '@/api/client';
import { mockDelay, withMock } from '@/api/mock';
import { maya, priya } from '@/api/mock-backend';

// The map (MAP-2 #46, docs/architecture/map.md) and the place sheet (MAP-3 #47)

/**
 * The filters a pin was fetched with, sent unchanged to the place's pages.
 * With `userId` it's one traveler's map (MAP-4 #95), and `audience` is ignored.
 */
export type MapFilters = { audience: MapAudience; category: LocationCategory | null; userId?: string | null };

// MapFilterQuery's params, as a plain object for the API client. The app sends
// audience or userId, never both (docs/architecture/map.md "Filters").
const filterQuery = ({ audience, category, userId }: MapFilters): Record<string, string> & MapFilterQuery => ({
  ...(userId ? { userId } : { audience }),
  ...(category ? { category } : {}),
});

/** Whose posts the filters count, for query keys: an audience, or one traveler */
export const mapScope = ({ audience, userId }: MapFilters): string => (userId ? `user:${userId}` : audience);

// The mock has no per-person data, so one traveler's map shows what friends see
const mockAudience = ({ audience, userId }: MapFilters): MapAudience => (userId ? 'friends' : audience);

const locationPath = (id: string, rest = '') => `/api/locations/${encodeURIComponent(id)}${rest}`;

export const getMapPins = withMock({
  live: true,
  real: (bounds: MapBounds, filters: MapFilters, signal?: AbortSignal) =>
    apiGet<MapPinsResponse>('/api/map/pins', { ...bounds, ...filterQuery(filters) }, { signal }),
  mock: async (bounds: MapBounds, filters: MapFilters, _signal?: AbortSignal) => {
    await mockDelay();
    return mockPins(bounds, filters);
  },
});

export const getLocationDetail = withMock({
  live: true,
  real: (id: string, filters: MapFilters) =>
    apiGet<LocationDetailResponse>(locationPath(id), filterQuery(filters)),
  mock: async (id: string, filters: MapFilters) => {
    await mockDelay();
    const place = MOCK_PLACES.find((p) => p.location.id === id);
    if (!place) return { ...mockFindPlace(id, locationPath(id)), postCount: 0, savedByMe: mockIsPlaceSavedAnywhere(id) };
    const stats = place.stats[mockAudience(filters)];
    return { ...place.location, rating: stats.rating, postCount: stats.postCount, savedByMe: place.location.provider !== 'custom' && mockIsPlaceSavedAnywhere(place.location.id) };
  },
});

/** A place from search someone has already put on Yuji, or null for a new one */
export const lookupPlace = withMock({
  live: true,
  real: async (placeId: string, filters: MapFilters): Promise<LocationDetailResponse | null> => {
    try {
      return await apiGet<LocationDetailResponse>('/api/locations/lookup', { placeId, ...filterQuery(filters) });
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) return null;
      throw error;
    }
  },
  mock: async (placeId: string, filters: MapFilters): Promise<LocationDetailResponse | null> => {
    await mockDelay();
    const place = MOCK_PLACES.find((p) => p.location.providerPlaceId === placeId);
    if (!place) return null;
    const stats = place.stats[mockAudience(filters)];
    return { ...place.location, rating: stats.rating, postCount: stats.postCount, savedByMe: place.location.provider !== 'custom' && mockIsPlaceSavedAnywhere(place.location.id) };
  },
});

export const getLocationPhotos = withMock({
  live: true,
  real: (id: string, filters: MapFilters) =>
    apiGet<LocationPhotosResponse>(locationPath(id, '/photos'), filterQuery(filters)),
  mock: async (): Promise<LocationPhotosResponse> => {
    await mockDelay();
    return { items: [] };
  },
});

export const getLocationPeople = withMock({
  live: true,
  real: (id: string, filters: MapFilters, sort: LocationPeopleSort) =>
    apiGet<LocationPeopleResponse>(locationPath(id, '/people'), { ...filterQuery(filters), sort }),
  mock: async (id: string, filters: MapFilters, sort: LocationPeopleSort): Promise<LocationPeopleResponse> => {
    await mockDelay();
    const place = MOCK_PLACES.find((p) => p.location.id === id);
    if (!place || mockAudience(filters) === 'me') return { items: [] };
    const items = [
      { user: maya, saveCount: 18, reviewCount: 2, postCount: 2, trip: { id: 'mock-trip-maya', title: 'Lisbon long weekend' } },
      { user: priya, saveCount: 5, reviewCount: 3, postCount: 3, trip: { id: 'mock-trip-priya', title: 'Portugal with the crew' } },
    ];
    return {
      items: items.sort((a, b) =>
        sort === 'reviews' ? b.reviewCount - a.reviewCount : b.saveCount - a.saveCount,
      ),
    };
  },
});

// Mock data: a few places in Lisbon and Porto, with what each audience sees

type MockStats = { postCount: number; rating: LocationRating | null };
type MockPlace = { location: LocationResponse; stats: Record<MapAudience, MockStats> };

const rating = (average: number, count: number): LocationRating => ({ average, count });
const NONE: MockStats = { postCount: 0, rating: null };

function mockPlace(
  id: string,
  name: string,
  city: string,
  category: LocationCategory | null,
  latitude: number,
  longitude: number,
  stats: Partial<Record<MapAudience, MockStats>>,
  provider: 'geoapify' | 'custom' = 'geoapify',
): MockPlace {
  const everyone = stats.everyone ?? NONE;
  const fixture = provider !== 'custom' ? mockLocations.find(place => place.id === id) : undefined;
  return {
    location: {
      id,
      provider,
      providerPlaceId: `mock-osm-${id}`,
      name,
      address: null,
      latitude,
      longitude,
      city,
      region: null,
      countryCode: 'PT',
      area: null,
      category,
      ...fixture,
      rating: everyone.rating,
    },
    stats: { me: stats.me ?? NONE, friends: stats.friends ?? NONE, everyone },
  };
}

const MOCK_PLACES: MockPlace[] = [
  mockPlace('map-castelo', 'Castelo de São Jorge', 'Lisbon', 'sightseeing', 38.7139, -9.1335, {
    friends: { postCount: 3, rating: rating(4.5, 3) },
    everyone: { postCount: 41, rating: rating(4.6, 38) },
  }),
  mockPlace('map-graca', 'Miradouro da Graça', 'Lisbon', 'sightseeing', 38.7166, -9.1312, {
    me: { postCount: 1, rating: rating(5, 1) },
    friends: { postCount: 4, rating: rating(4.8, 4) },
    everyone: { postCount: 22, rating: rating(4.7, 20) },
  }),
  mockPlace('map-timeout', 'Time Out Market', 'Lisbon', 'food', 38.7071, -9.1459, {
    friends: { postCount: 12, rating: rating(4.6, 12) },
    everyone: { postCount: 96, rating: rating(4.4, 90) },
  }),
  mockPlace('map-ramiro', 'Cervejaria Ramiro', 'Lisbon', 'food', 38.7206, -9.1355, {
    friends: { postCount: 2, rating: rating(4.9, 2) },
    everyone: { postCount: 30, rating: rating(4.8, 29) },
  }),
  mockPlace('map-belem', 'Pastéis de Belém', 'Lisbon', 'food', 38.6975, -9.2032, {
    me: { postCount: 1, rating: null },
    friends: { postCount: 1, rating: rating(4.7, 1) },
    everyone: { postCount: 64, rating: rating(4.7, 60) },
  }),
  mockPlace('map-lx', 'LX Factory', 'Lisbon', 'activities', 38.7033, -9.1785, {
    everyone: { postCount: 3, rating: null },
  }),
  mockPlace('map-cove', 'Secret rooftop', 'Lisbon', null, 38.7105, -9.1405, {
    friends: { postCount: 1, rating: null },
    everyone: { postCount: 1, rating: null },
  }, 'custom'),
  mockPlace('map-lello', 'Livraria Lello', 'Porto', 'sightseeing', 41.1469, -8.6149, {
    everyone: { postCount: 18, rating: rating(4.3, 15) },
  }),
  mockPlace('map-ribeira', 'Cais da Ribeira', 'Porto', 'sightseeing', 41.1407, -8.6131, {
    friends: { postCount: 1, rating: rating(4, 1) },
    everyone: { postCount: 9, rating: rating(4.5, 8) },
  }),
];

function inBounds({ latitude, longitude }: LatLngLike, b: MapBounds): boolean {
  if (latitude < b.south || latitude > b.north) return false;
  return b.west <= b.east ? longitude >= b.west && longitude <= b.east : longitude >= b.west || longitude <= b.east;
}
type LatLngLike = { latitude: number; longitude: number };

function combine(ratings: (LocationRating | null)[]): LocationRating | null {
  let count = 0;
  let sum = 0;
  for (const r of ratings) {
    if (!r) continue;
    count += r.count;
    sum += r.average * r.count;
  }
  return count ? rating(Math.round((sum / count) * 10) / 10, count) : null;
}

// Clusters by city once the viewport is wider than a few degrees, so the
// mock shows both kinds of pin
function mockPins(bounds: MapBounds, filters: MapFilters): MapPinsResponse {
  const audience = mockAudience(filters);
  const { category } = filters;
  const matching = MOCK_PLACES.filter(
    (p) =>
      p.stats[audience].postCount > 0 &&
      (!category || p.location.category === category) &&
      inBounds(p.location, bounds),
  );
  const totals = {
    locationCount: matching.length,
    postCount: matching.reduce((sum, p) => sum + p.stats[audience].postCount, 0),
  };
  const toPin = (p: MockPlace): MapPin => ({
    kind: 'place',
    location: { ...p.location, savedByMe: p.location.provider !== 'custom' && mockIsPlaceSavedAnywhere(p.location.id) },
    postCount: p.stats[audience].postCount,
    rating: p.stats[audience].rating,
  });
  if (bounds.north - bounds.south < 3) return { pins: matching.map(toPin), clustered: false, totals };

  const byCity = new Map<string, MockPlace[]>();
  for (const p of matching) byCity.set(p.location.city ?? '', [...(byCity.get(p.location.city ?? '') ?? []), p]);
  const pins = [...byCity.entries()].map(([city, places]): MapPin => {
    if (places.length === 1) return toPin(places[0]);
    const lats = places.map((p) => p.location.latitude);
    const lngs = places.map((p) => p.location.longitude);
    return {
      kind: 'cluster',
      id: `mock-${city}`,
      latitude: lats.reduce((a, b) => a + b) / lats.length,
      longitude: lngs.reduce((a, b) => a + b) / lngs.length,
      locationCount: places.length,
      postCount: places.reduce((sum, p) => sum + p.stats[audience].postCount, 0),
      rating: combine(places.map((p) => p.stats[audience].rating)),
      bounds: { north: Math.max(...lats), south: Math.min(...lats), east: Math.max(...lngs), west: Math.min(...lngs) },
    };
  });
  return { pins, clustered: true, totals };
}

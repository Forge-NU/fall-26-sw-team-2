import { Injectable, NotFoundException } from '@nestjs/common';
import type {
  GeocodeResponse,
  LocationCategory,
  PlaceAutocompleteQuery,
  PlaceCategoryQuery,
  PlaceSuggestion,
  ProviderPlace,
} from 'shared-types';
import { GeoapifyBadRequestError, GeoapifyClient } from './geoapify.client';
import {
  GEOAPIFY_CATEGORIES,
  featureType,
  parseOsmId,
  toProviderPlace,
  toSuggestion,
  type GeoapifyFeatures,
  type GeoapifyResult,
  type GeoapifyResults,
} from './geoapify-mapping';

const SUGGESTION_LIMIT = 8;
// Ask for more than are shown: transit stops and the chip's other categories
// are dropped after
const REQUEST_LIMIT = 20;
const CATEGORY_PLACES_LIMIT = 25;
// A map viewport is searched as a circle around its center at least this wide,
// so a zoomed-in map still finds the place a few streets off screen (a rect
// filter left two results for "fenway" on a zoomed-in Boston map). Capped
// at the radius the DTO allows.
const MIN_VIEWPORT_RADIUS_M = 50_000;
const MAX_VIEWPORT_RADIUS_M = 1_000_000;
// Amenities nobody posts about that crowd out the places people do ("Fenway"
// returned four Green Line and bus stops)
const NOISE_CATEGORIES = ['public_transport', 'rental', 'parking', 'service'];
// Geoapify's type filter takes one type, so an area search asks for each
const AREA_TYPES = ['country', 'state', 'city'] as const;
const AREA_LIMIT_PER_TYPE = 4;

// About 10 m: map moves smaller than that reuse the cached response
const round = (n: number) => Math.round(n * 10_000) / 10_000;

type Box = { west: number; south: number; east: number; north: number };

const hasBox = (q: Partial<Box>): q is Box =>
  q.west !== undefined &&
  q.south !== undefined &&
  q.east !== undefined &&
  q.north !== undefined;

// A map box snaps outward to a 0.01° grid (about 1 km), so small pans ask for
// the same box and hit the cache. Outward keeps the whole viewport covered.
// The epsilon keeps float noise (38.73 * 100 = 3873.0000000000005) from
// growing the box by a step.
const GRID = 100;
const floorToGrid = (n: number) => Math.floor(n * GRID + 1e-9) / GRID;
const ceilToGrid = (n: number) => Math.ceil(n * GRID - 1e-9) / GRID;

// Geoapify's rect filter can't cross the antimeridian
const rect = ({ west, south, east, north }: Box) =>
  west > east
    ? null
    : `rect:${[
        floorToGrid(west),
        floorToGrid(south),
        ceilToGrid(east),
        ceilToGrid(north),
      ].join(',')}`;

/**
 * Place search for the app (LOC-4 #217). The app never calls a map provider:
 * these wrap Geoapify, and POST /api/locations/resolve uses details() to
 * store what Geoapify returns rather than what the app sent.
 */
@Injectable()
export class PlacesService {
  constructor(private readonly geoapify: GeoapifyClient) {}

  async autocomplete(
    query: PlaceAutocompleteQuery,
  ): Promise<PlaceSuggestion[]> {
    if (query.scope === 'area') return this.searchAreas(query.q);

    // type=amenity plus a viewport, circle or country. Location bias alone
    // lets same-named streets on other continents win ("Tivoli Gardens" in
    // Copenhagen returned a street 6,000 km away).
    const { filter, bias } = scopeOf(query);
    const data = await this.geoapify.get<GeoapifyResults>(
      '/v1/geocode/autocomplete',
      {
        text: query.q,
        type: 'amenity',
        limit: String(REQUEST_LIMIT),
        lang: 'en',
        format: 'json',
        ...(filter && { filter }),
        ...(bias && { bias }),
      },
    );
    return data.results
      .filter((r) => !isNoise(r))
      .map(toSuggestion)
      .filter((s): s is PlaceSuggestion => s !== null)
      .filter((s) => !query.category || s.category === query.category)
      .slice(0, SUGGESTION_LIMIT);
  }

  // Cities, regions and countries for a trip's destination, most important
  // first ("Lisbon" the city before the district)
  private async searchAreas(text: string): Promise<PlaceSuggestion[]> {
    const lists = await Promise.all(
      AREA_TYPES.map((type) =>
        this.geoapify.get<GeoapifyResults>('/v1/geocode/autocomplete', {
          text,
          type,
          limit: String(AREA_LIMIT_PER_TYPE),
          lang: 'en',
          format: 'json',
        }),
      ),
    );
    const seen = new Set<string>();
    return lists
      .flatMap((list) => list.results)
      .sort((a, b) => importance(b) - importance(a))
      .filter((r) => !seen.has(r.place_id) && seen.add(r.place_id))
      .map(toSuggestion)
      .filter((s): s is PlaceSuggestion => s !== null)
      .slice(0, SUGGESTION_LIMIT);
  }

  /** A place by a placeId from autocomplete, category or an earlier details call */
  async details(placeId: string): Promise<ProviderPlace> {
    const osm = parseOsmId(placeId);
    const data = await this.geoapify
      .get<GeoapifyFeatures>('/v2/place-details', {
        ...(osm
          ? { osm_type: osm.osmType, osm_id: osm.osmId }
          : { id: placeId }),
        features: 'details',
        lang: 'en',
      })
      .catch((e: unknown) => {
        // "Invalid Place ID"
        if (e instanceof GeoapifyBadRequestError) return { features: [] };
        throw e;
      });
    const feature = data.features?.[0];
    const place = feature ? toProviderPlace(feature) : null;
    if (!place) throw new NotFoundException('Place not found');
    return place;
  }

  /** Up to 25 named places of one category in a map box (MAP-3 #47) */
  async category(query: PlaceCategoryQuery): Promise<ProviderPlace[]> {
    const filter = rect(query);
    if (!filter) return [];
    const data = await this.geoapify.get<GeoapifyFeatures>('/v2/places', {
      categories: GEOAPIFY_CATEGORIES[query.category],
      conditions: 'named',
      filter,
      limit: String(CATEGORY_PLACES_LIMIT),
      lang: 'en',
    });
    return data.features
      .map(toProviderPlace)
      .filter((p): p is ProviderPlace => p !== null)
      .map((p) => withCategory(p, query.category));
  }

  /**
   * Where a trip's destination text is, to start the drop-a-pin map and
   * scope place search there (#94 LOC-2). Never stored.
   */
  async geocode(text: string): Promise<GeocodeResponse> {
    const data = await this.geoapify.get<GeoapifyResults>(
      '/v1/geocode/search',
      { text, limit: '1', lang: 'en', format: 'json' },
    );
    const result = data.results[0];
    if (!result) return { point: null };
    return {
      point: {
        latitude: result.lat,
        longitude: result.lon,
        featureType: featureType(result.result_type),
        countryCode: result.country_code?.toUpperCase() ?? null,
      },
    };
  }
}

// Found under this chip, so it takes the chip's category
const withCategory = (
  place: ProviderPlace,
  category: LocationCategory,
): ProviderPlace => ({ ...place, category });

const importance = (r: GeoapifyResult) => r.rank?.importance ?? 0;

const isNoise = (r: GeoapifyResult) =>
  (r.category ?? '')
    .split(';')
    .some((c) =>
      NOISE_CATEGORIES.some((n) => c === n || c.startsWith(`${n}.`)),
    );

// Half the viewport's diagonal, in meters (equirectangular is plenty here)
function halfDiagonalMeters({ west, south, east, north }: Box): number {
  const rad = Math.PI / 180;
  const x = (east - west) * rad * Math.cos(((south + north) / 2) * rad);
  const y = (north - south) * rad;
  return (Math.sqrt(x * x + y * y) * 6_371_000) / 2;
}

// The autocomplete filter and bias for a poi search: a circle around the
// viewport if there is one, else the circle, else the country. Unscoped only
// when the app has none of them (no trip, no location permission).
function scopeOf(query: PlaceAutocompleteQuery): {
  filter: string | null;
  bias: string | null;
} {
  const box = hasBox(query) && rect(query) ? query : null;
  if (box) {
    const lon = round((box.west + box.east) / 2);
    const lat = round((box.south + box.north) / 2);
    const meters = Math.round(
      Math.min(
        Math.max(halfDiagonalMeters(box), MIN_VIEWPORT_RADIUS_M),
        MAX_VIEWPORT_RADIUS_M,
      ),
    );
    return {
      filter: `circle:${lon},${lat},${meters}`,
      bias: `proximity:${lon},${lat}`,
    };
  }
  if (
    query.latitude !== undefined &&
    query.longitude !== undefined &&
    query.radiusKm !== undefined
  ) {
    const lon = round(query.longitude);
    const lat = round(query.latitude);
    const meters = Math.round(query.radiusKm * 1000);
    return {
      filter: `circle:${lon},${lat},${meters}`,
      bias: `proximity:${lon},${lat}`,
    };
  }
  if (query.countryCode) {
    return {
      filter: `countrycode:${query.countryCode.toLowerCase()}`,
      bias: null,
    };
  }
  return { filter: null, bias: null };
}

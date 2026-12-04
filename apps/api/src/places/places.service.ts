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
// With a category chip on, ask for more and keep the ones in that category
const CATEGORY_SUGGESTION_LIMIT = 20;
const CATEGORY_PLACES_LIMIT = 25;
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

// Geoapify's rect filter can't cross the antimeridian
const rect = ({ west, south, east, north }: Box) =>
  west > east
    ? null
    : `rect:${[west, south, east, north].map(round).join(',')}`;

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
        limit: String(
          query.category ? CATEGORY_SUGGESTION_LIMIT : SUGGESTION_LIMIT,
        ),
        lang: 'en',
        format: 'json',
        ...(filter && { filter }),
        ...(bias && { bias }),
      },
    );
    return data.results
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

// The autocomplete filter and bias for a poi search: the viewport if there is
// one, else the circle, else the country. Unscoped only when the app has none
// of them (no trip, no location permission).
function scopeOf(query: PlaceAutocompleteQuery): {
  filter: string | null;
  bias: string | null;
} {
  const box = hasBox(query) ? query : null;
  const boxFilter = box ? rect(box) : null;
  if (box && boxFilter) {
    const lon = (box.west + box.east) / 2;
    const lat = (box.south + box.north) / 2;
    return { filter: boxFilter, bias: `proximity:${round(lon)},${round(lat)}` };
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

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
  GooglePlaceNotFoundError,
  GooglePlacesBadRequestError,
  GooglePlacesClient,
} from './google-places.client';
import {
  AUTOCOMPLETE_FIELDS,
  DETAILS_FIELDS,
  NAMES_FIELDS,
  POINT_FIELDS,
  TEXT_SEARCH_ID_FIELDS,
  categoryFromGoogle,
  GOOGLE_CATEGORY_TYPES,
  NEARBY_FIELDS,
  placeProviderOf,
  toProviderPlaceFromGoogle,
  toSuggestionFromGoogle,
  type GoogleAutocompleteResponse,
  type GooglePlace,
  type GooglePlaces,
} from './google-mapping';
import {
  featureType,
  parseOsmId,
  toProviderPlace,
  toSuggestion,
  type GeoapifyFeatures,
  type GeoapifyResult,
  type GeoapifyResults,
} from './geoapify-mapping';

/** What a Google row stores: its coordinates and our category */
export type GooglePoint = {
  placeId: string;
  latitude: number;
  longitude: number;
  category: LocationCategory | null;
};

/** What LOC-8 fills into a Google place's LocationResponse, live */
export type GoogleNames = {
  name: string;
  address: string | null;
  city: string | null;
  region: string | null;
  countryCode: string | null;
  area: string | null;
};

/** Where a search is centred, to bias Google's Text Search there */
export type SearchBias = {
  latitude: number;
  longitude: number;
  radiusKm?: number;
};

const SUGGESTION_LIMIT = 8;
// Text Search returns at most 20 per page; Yuji only asks for the first
const TEXT_SEARCH_LIMIT = 20;
// Nearby Search returns at most 20
const CATEGORY_PLACES_LIMIT = 20;
// Google's largest circle, for a location bias or a Nearby Search restriction
const MAX_GOOGLE_RADIUS_M = 50_000;
// Geoapify's type filter takes one type, so an area search asks for each
const AREA_TYPES = ['country', 'state', 'city'] as const;
const AREA_LIMIT_PER_TYPE = 4;

// About 10 m
const round = (n: number) => Math.round(n * 10_000) / 10_000;

type Box = { west: number; south: number; east: number; north: number };

const hasBox = (q: Partial<Box>): q is Box =>
  q.west !== undefined &&
  q.south !== undefined &&
  q.east !== undefined &&
  q.north !== undefined;

/**
 * Place search for the app. The app never calls a place provider: points of
 * interest come from Google Places (LOC-6 #261), and cities, countries and
 * geocoding from Geoapify (LOC-4 #217). POST /api/locations/resolve uses
 * details() to store what the provider returns rather than what the app sent.
 */
@Injectable()
export class PlacesService {
  constructor(
    private readonly geoapify: GeoapifyClient,
    private readonly google: GooglePlacesClient,
  ) {}

  async autocomplete(
    query: PlaceAutocompleteQuery,
  ): Promise<PlaceSuggestion[]> {
    if (query.scope === 'area') return this.searchAreas(query.q);

    // Points of interest come from Google (LOC-6 #261). Cities and
    // countries are left to scope=area (Geoapify), which New trip stores as
    // text; the map search asks for both.
    const data = await this.google.post<GoogleAutocompleteResponse>(
      '/places:autocomplete',
      AUTOCOMPLETE_FIELDS,
      {
        input: query.q,
        languageCode: 'en',
        ...(query.sessionToken && { sessionToken: query.sessionToken }),
        ...googleScopeOf(query),
      },
    );
    return (data.suggestions ?? [])
      .flatMap((s) => (s.placePrediction ? [s.placePrediction] : []))
      .map(toSuggestionFromGoogle)
      .filter((s): s is PlaceSuggestion => s !== null)
      .filter((s) => s.featureType === 'poi')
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

  /**
   * A place by a placeId from autocomplete, category or an earlier details
   * call: a Google place ID for points of interest, a Geoapify or
   * OpenStreetMap ID for cities and countries (scope=area) and older rows.
   * A sessionToken from autocomplete closes Google's autocomplete session, so
   * its keystrokes aren't billed one by one.
   */
  async details(
    placeId: string,
    sessionToken?: string,
  ): Promise<ProviderPlace> {
    const place =
      placeProviderOf(placeId) === 'google'
        ? await this.googleDetails(placeId, sessionToken)
        : await this.geoapifyDetails(placeId);
    if (!place) throw new NotFoundException('Place not found');
    return place;
  }

  /**
   * Only what a Google row may store (LOC-7 #262): the place's coordinates
   * and our category from its types. Essentials fields only. A sessionToken
   * ends the autocomplete session the place was picked from.
   */
  async googlePoint(
    placeId: string,
    sessionToken?: string,
  ): Promise<GooglePoint> {
    const data = await this.google.get<GooglePlace>(
      `/places/${encodeURIComponent(placeId)}`,
      POINT_FIELDS,
      sessionToken ? { sessionToken } : {},
    );
    if (!data.location) throw new GooglePlaceNotFoundError();
    return {
      placeId: data.id || placeId,
      latitude: data.location.latitude,
      longitude: data.location.longitude,
      category: categoryFromGoogle(data.types),
    };
  }

  /**
   * A Google place's name and address, to show and never store (LOC-8
   * #263). displayName makes this a Pro call.
   */
  async googleNames(placeId: string): Promise<GoogleNames> {
    const data = await this.google.get<GooglePlace>(
      `/places/${encodeURIComponent(placeId)}`,
      NAMES_FIELDS,
      { languageCode: 'en' },
    );
    const place = toProviderPlaceFromGoogle({
      ...data,
      // Not asked for; the mapping only needs a point to accept the place
      location: { latitude: 0, longitude: 0 },
    });
    if (!place) throw new GooglePlaceNotFoundError();
    const { name, address, city, region, countryCode, area } = place;
    return { name, address, city, region, countryCode, area };
  }

  /**
   * The Google place IDs matching a search text, best first (LOC-9 #264),
   * for matching against stored Google rows, which have no name to search.
   * IDs only, which Text Search doesn't bill. Biased to `bias`, not limited
   * to it: the search's own distance filter does that on stored coordinates.
   */
  async googleTextSearchIds(
    text: string,
    bias?: SearchBias,
  ): Promise<string[]> {
    const data = await this.google.post<GooglePlaces>(
      '/places:searchText',
      TEXT_SEARCH_ID_FIELDS,
      {
        textQuery: text,
        pageSize: TEXT_SEARCH_LIMIT,
        languageCode: 'en',
        ...(bias && {
          locationBias: {
            circle: {
              center: {
                latitude: round(bias.latitude),
                longitude: round(bias.longitude),
              },
              radius:
                bias.radiusKm === undefined
                  ? MAX_GOOGLE_RADIUS_M
                  : Math.min(bias.radiusKm * 1000, MAX_GOOGLE_RADIUS_M),
            },
          },
        }),
      },
    );
    return [...new Set((data.places ?? []).map((p) => p.id).filter(Boolean))];
  }

  private async googleDetails(
    placeId: string,
    sessionToken?: string,
  ): Promise<ProviderPlace | null> {
    const data = await this.google
      .get<GooglePlace>(
        `/places/${encodeURIComponent(placeId)}`,
        DETAILS_FIELDS,
        { languageCode: 'en', ...(sessionToken && { sessionToken }) },
      )
      .catch((e: unknown) => {
        if (
          e instanceof GooglePlaceNotFoundError ||
          e instanceof GooglePlacesBadRequestError
        )
          return null;
        throw e;
      });
    return data ? toProviderPlaceFromGoogle(data) : null;
  }

  private async geoapifyDetails(
    placeId: string,
  ): Promise<ProviderPlace | null> {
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
    return feature ? toProviderPlace(feature) : null;
  }

  /**
   * Up to 20 places of one category in a map box (MAP-3 #47), from Google's
   * Nearby Search: a circle around the box (at most 50 km across, Google's
   * limit), then only those inside the box.
   */
  async category(query: PlaceCategoryQuery): Promise<ProviderPlace[]> {
    if (query.west > query.east) return [];
    const center = {
      latitude: round((query.south + query.north) / 2),
      longitude: round((query.west + query.east) / 2),
    };
    const radius = Math.max(
      1,
      Math.round(Math.min(halfDiagonalMeters(query), MAX_GOOGLE_RADIUS_M)),
    );
    const data = await this.google.post<GooglePlaces>(
      '/places:searchNearby',
      NEARBY_FIELDS,
      {
        includedTypes: GOOGLE_CATEGORY_TYPES[query.category],
        maxResultCount: CATEGORY_PLACES_LIMIT,
        languageCode: 'en',
        locationRestriction: { circle: { center, radius } },
      },
    );
    return (data.places ?? [])
      .map(toProviderPlaceFromGoogle)
      .filter((p): p is ProviderPlace => p !== null)
      .filter((p) => inBox(p, query))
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

// Half the viewport's diagonal, in meters (equirectangular is plenty here)
function halfDiagonalMeters({ west, south, east, north }: Box): number {
  const rad = Math.PI / 180;
  const x = (east - west) * rad * Math.cos(((south + north) / 2) * rad);
  const y = (north - south) * rad;
  return (Math.sqrt(x * x + y * y) * 6_371_000) / 2;
}

const inBox = (p: { latitude: number; longitude: number }, box: Box) =>
  p.latitude >= box.south &&
  p.latitude <= box.north &&
  p.longitude >= box.west &&
  p.longitude <= box.east;

// Google's location bias for a poi search: the viewport if there is one, else
// the circle (Google caps it at 50 km), else only the country. Bias, not a
// filter: Google ranks nearby places first but still finds the one far away
// the person typed exactly ("Ichiran" from Boston), which Geoapify needed a
// hard filter for. Unscoped when the app has none of them.
function googleScopeOf(query: PlaceAutocompleteQuery): Record<string, unknown> {
  if (hasBox(query) && query.west <= query.east) {
    return {
      locationBias: {
        rectangle: {
          low: { latitude: query.south, longitude: query.west },
          high: { latitude: query.north, longitude: query.east },
        },
      },
    };
  }
  if (
    query.latitude !== undefined &&
    query.longitude !== undefined &&
    query.radiusKm !== undefined
  ) {
    return {
      locationBias: {
        circle: {
          center: {
            latitude: round(query.latitude),
            longitude: round(query.longitude),
          },
          radius: Math.min(query.radiusKm * 1000, MAX_GOOGLE_RADIUS_M),
        },
      },
    };
  }
  if (query.countryCode) {
    return { includedRegionCodes: [query.countryCode.toLowerCase()] };
  }
  return {};
}

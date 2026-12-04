import type {
  LocationCategory,
  PlaceFeatureType,
  PlaceSuggestion,
  ProviderPlace,
} from 'shared-types';

// Geoapify response shapes, only the fields Yuji reads
// (https://apidocs.geoapify.com).

/** A row of /v1/geocode/autocomplete and /v1/geocode/search (format=json) */
export type GeoapifyResult = {
  place_id: string;
  name?: string;
  formatted?: string;
  address_line1?: string;
  address_line2?: string;
  result_type?: string;
  /** One category, e.g. "catering.restaurant", for amenities */
  category?: string;
  city?: string;
  state?: string;
  country_code?: string;
  lat: number;
  lon: number;
  rank?: { importance?: number; confidence?: number };
};

export type GeoapifyResults = { results: GeoapifyResult[] };

/** A feature of /v2/places and /v2/place-details */
export type GeoapifyFeature = {
  properties: {
    place_id: string;
    name?: string;
    formatted?: string;
    address_line1?: string;
    address_line2?: string;
    categories?: string[];
    street?: string;
    housenumber?: string;
    suburb?: string;
    quarter?: string;
    neighbourhood?: string;
    district?: string;
    city?: string;
    state?: string;
    country_code?: string;
    lat: number;
    lon: number;
    datasource?: {
      raw?: {
        osm_type?: string;
        osm_id?: number;
        'name:en'?: string;
      };
    };
  };
};

export type GeoapifyFeatures = { features: GeoapifyFeature[] };

// Geoapify categories for each app category, for the map's category chips
// (/v2/places?categories=). Checked against the API on 2026-12-04.
export const GEOAPIFY_CATEGORIES: Record<LocationCategory, string> = {
  food: 'catering.restaurant,catering.cafe,catering.fast_food,catering.bar,catering.pub,catering.ice_cream',
  hotels:
    'accommodation.hotel,accommodation.hostel,accommodation.guest_house,accommodation.motel',
  sightseeing: 'tourism.sights,tourism.attraction,entertainment.museum',
  activities: [
    'entertainment.zoo',
    'entertainment.aquarium',
    'entertainment.theme_park',
    'entertainment.water_park',
    'entertainment.cinema',
    'entertainment.activity_park',
    'entertainment.bowling_alley',
    'entertainment.escape_game',
    'entertainment.miniature_golf',
    'entertainment.planetarium',
    'sport.stadium',
    'beach',
    'adult.nightclub',
  ].join(','),
};

// Geoapify category prefixes in priority order: the first rule any of a
// place's categories falls under decides. A hotel tagged tourism.sights is a
// hotel; a theme park tagged tourism.sights is an activity; a museum is a
// sight. Museums and culture come before the rest of entertainment.
const CATEGORY_RULES: [prefix: string, category: LocationCategory][] = [
  ['accommodation', 'hotels'],
  ['catering', 'food'],
  ['commercial.food_and_drink', 'food'],
  ['entertainment.museum', 'sightseeing'],
  ['entertainment.culture', 'sightseeing'],
  ['entertainment', 'activities'],
  ['sport', 'activities'],
  ['tourism.sights', 'sightseeing'],
  ['tourism.attraction', 'sightseeing'],
  ['heritage', 'sightseeing'],
  ['religion.place_of_worship', 'sightseeing'],
  ['building.historic', 'sightseeing'],
  ['leisure.park', 'sightseeing'],
  ['beach', 'activities'],
  ['adult.nightclub', 'activities'],
  ['leisure', 'activities'],
  ['tourism', 'sightseeing'],
];

const under = (category: string, prefix: string) =>
  category === prefix || category.startsWith(`${prefix}.`);

/** The app category for a place's Geoapify categories, or null if none match */
export function categoryFromGeoapify(
  categories: readonly string[] | undefined,
): LocationCategory | null {
  if (!categories?.length) return null;
  const rule = CATEGORY_RULES.find(([prefix]) =>
    categories.some((c) => under(c, prefix)),
  );
  return rule?.[1] ?? null;
}

const FEATURE_TYPES: Record<string, PlaceFeatureType> = {
  amenity: 'poi',
  building: 'poi',
  street: 'street',
  suburb: 'neighborhood',
  district: 'neighborhood',
  postcode: 'address',
  city: 'place',
  county: 'district',
  state: 'region',
  country: 'country',
};

export function featureType(resultType: string | undefined): PlaceFeatureType {
  return (resultType && FEATURE_TYPES[resultType]) || 'address';
}

/**
 * The ID a locations row stores. Geoapify's place_id isn't stable across its
 * endpoints (autocomplete, place details and places each return a different
 * one for Tivoli), so OpenStreetMap's type and ID are used when the place has
 * them: "w314752241" is way 314752241. GET /v2/place-details takes either.
 */
export function stablePlaceId(feature: GeoapifyFeature): string {
  const raw = feature.properties.datasource?.raw;
  const type = raw?.osm_type?.toLowerCase();
  if (type && ['n', 'w', 'r'].includes(type) && Number.isInteger(raw?.osm_id)) {
    return `${type}${raw!.osm_id}`;
  }
  return feature.properties.place_id;
}

/** An OSM ID from stablePlaceId, rather than a Geoapify place_id */
export function parseOsmId(
  placeId: string,
): { osmType: string; osmId: string } | null {
  const match = /^([nwr])(\d{1,20})$/.exec(placeId);
  return match ? { osmType: match[1], osmId: match[2] } : null;
}

// Second line of the address when the first is the place's name
// ("Tivoli Gardens" / "Vesterbrogade, 1609 Copenhagen, Denmark"), else the
// whole address
function addressOf(
  p: {
    formatted?: string;
    address_line1?: string;
    address_line2?: string;
  },
  name: string,
): string | null {
  if (p.address_line1 && p.address_line1 === name)
    return p.address_line2 ?? null;
  return p.formatted ?? null;
}

/**
 * The neighbourhood or street a place is in, without the city, for bucket and
 * saved place rows (#136 BUCKET-1): the most local named area Geoapify gives
 * (suburb, quarter, neighbourhood, district), else its street. The street
 * comes from Geoapify's street field, never from the address text alone, so
 * a postcode line ("1100-148 Lisboa") can't become the area. When the
 * address's first part names that street it's used as written, with its
 * house number ("R. de Belém 84-92"). Null when it would only repeat the
 * name or the city.
 */
export function areaOf(
  p: GeoapifyFeature['properties'],
  name: string,
): string | null {
  const repeats = (value: string) =>
    [name, p.city].some((v) => v?.trim().toLowerCase() === value.toLowerCase());
  const named = [p.suburb, p.quarter, p.neighbourhood, p.district]
    .map((v) => v?.trim())
    .find((v): v is string => !!v && !repeats(v));
  if (named) return named;

  const street = p.street?.trim();
  if (!street || repeats(street)) return null;
  const firstPart = addressOf(p, p.address_line1 ?? name)
    ?.split(',')[0]
    ?.trim();
  if (firstPart?.toLowerCase().includes(street.toLowerCase())) return firstPart;
  const number = p.housenumber?.trim();
  return number ? `${street} ${number}` : street;
}

const countryCodeOf = (code: string | undefined) =>
  code && /^[a-z]{2}$/i.test(code) ? code.toUpperCase() : null;

export function toProviderPlace(
  feature: GeoapifyFeature,
): ProviderPlace | null {
  const p = feature.properties;
  const name =
    p.datasource?.raw?.['name:en'] ?? p.name ?? p.address_line1 ?? null;
  if (!name) return null;
  return {
    kind: 'place',
    placeId: stablePlaceId(feature),
    name,
    latitude: p.lat,
    longitude: p.lon,
    address: addressOf(p, p.address_line1 ?? name),
    city: p.city ?? null,
    region: p.state ?? null,
    countryCode: countryCodeOf(p.country_code),
    area: areaOf(p, name),
    category: categoryFromGeoapify(p.categories),
  };
}

export function toSuggestion(result: GeoapifyResult): PlaceSuggestion | null {
  const name = result.name ?? result.address_line1;
  if (!name) return null;
  return {
    placeId: result.place_id,
    name,
    description:
      result.address_line1 === name
        ? (result.address_line2 ?? null)
        : (result.formatted ?? null),
    featureType: featureType(result.result_type),
    latitude: result.lat,
    longitude: result.lon,
    category: categoryFromGeoapify(result.category ? [result.category] : []),
  };
}

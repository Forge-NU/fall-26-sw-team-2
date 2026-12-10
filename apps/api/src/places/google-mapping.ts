import type {
  LocationCategory,
  PlaceFeatureType,
  PlaceSuggestion,
  ProviderPlace,
} from 'shared-types';

// Google Places API (New) response shapes, only the fields Yuji asks for
// (https://developers.google.com/maps/documentation/places/web-service).

/** One row of places:autocomplete */
export type GoogleAutocompleteResponse = {
  suggestions?: {
    placePrediction?: {
      placeId: string;
      text?: { text: string };
      structuredFormat?: {
        mainText?: { text: string };
        secondaryText?: { text: string };
      };
      types?: string[];
    };
  }[];
};

export type GoogleAddressComponent = {
  longText?: string;
  shortText?: string;
  types?: string[];
};

/** A place from Place Details, Nearby Search or Text Search */
export type GooglePlace = {
  id: string;
  displayName?: { text: string; languageCode?: string };
  formattedAddress?: string;
  addressComponents?: GoogleAddressComponent[];
  location?: { latitude: number; longitude: number };
  types?: string[];
};

export type GooglePlaces = { places?: GooglePlace[] };

// Field masks. displayName is the only Pro field: anything else from the Pro
// list (primaryType, businessStatus, googleMapsUri...) would bill the call as
// Pro even without it, so stick to Essentials fields plus displayName.
export const AUTOCOMPLETE_FIELDS =
  'suggestions.placePrediction.placeId,suggestions.placePrediction.text,suggestions.placePrediction.structuredFormat,suggestions.placePrediction.types';
export const DETAILS_FIELDS =
  'id,displayName,formattedAddress,addressComponents,location,types';
// What a stored Google row needs (LOC-7 #262): coordinates and types for the
// category. Essentials only, the cheapest tier with a location.
export const POINT_FIELDS = 'id,location,types';
// What a response shows for a stored Google place (LOC-8 #263), fetched live
export const NAMES_FIELDS = 'id,displayName,formattedAddress,addressComponents';
// Text Search for Yuji's own search (LOC-9 #264): IDs only, which Google
// doesn't bill
export const TEXT_SEARCH_ID_FIELDS = 'places.id';
export const NEARBY_FIELDS = DETAILS_FIELDS.split(',')
  .map((f) => `places.${f}`)
  .join(',');

/**
 * Google place types each map chip asks Nearby Search for (`includedTypes`,
 * at most 50). Checked against the API on 2026-12-09: every one is accepted.
 * `place_of_worship` isn't (400), so churches go in by `church`.
 */
export const GOOGLE_CATEGORY_TYPES: Record<LocationCategory, string[]> = {
  food: [
    'restaurant',
    'cafe',
    'coffee_shop',
    'bakery',
    'bar',
    'pub',
    'wine_bar',
    'ice_cream_shop',
    'meal_takeaway',
    'food_court',
  ],
  hotels: [
    'lodging',
    'hotel',
    'hostel',
    'motel',
    'guest_house',
    'bed_and_breakfast',
    'resort_hotel',
    'inn',
  ],
  sightseeing: [
    'tourist_attraction',
    'museum',
    'art_gallery',
    'historical_landmark',
    'historical_place',
    'cultural_landmark',
    'monument',
    'church',
    'observation_deck',
    'national_park',
    'botanical_garden',
    'plaza',
  ],
  activities: [
    'amusement_park',
    'water_park',
    'aquarium',
    'zoo',
    'bowling_alley',
    'movie_theater',
    'night_club',
    'stadium',
    'beach',
    'hiking_area',
    'ski_resort',
    'marina',
    'golf_course',
    'casino',
  ],
};

// Types that decide a category, in priority order: the first rule any of a
// place's types matches wins. A hotel with a restaurant is a hotel; a museum
// tagged tourist_attraction is a sight; a theme park tagged tourist_attraction
// is an activity. Parks and places of worship are sights, like Geoapify's
// leisure.park and religion rules.
const CATEGORY_RULES: [match: (type: string) => boolean, LocationCategory][] = [
  [(t) => GOOGLE_CATEGORY_TYPES.hotels.includes(t), 'hotels'],
  [
    (t) =>
      GOOGLE_CATEGORY_TYPES.food.includes(t) ||
      t.endsWith('_restaurant') ||
      t === 'food',
    'food',
  ],
  [
    (t) =>
      [
        'museum',
        'art_gallery',
        'historical_landmark',
        'historical_place',
        'cultural_landmark',
        'monument',
      ].includes(t),
    'sightseeing',
  ],
  [(t) => GOOGLE_CATEGORY_TYPES.activities.includes(t), 'activities'],
  [
    (t) =>
      GOOGLE_CATEGORY_TYPES.sightseeing.includes(t) ||
      ['park', 'place_of_worship', 'mosque', 'synagogue', 'temple'].includes(t),
    'sightseeing',
  ],
];

/** The app category for a place's Google types, or null if none match */
export function categoryFromGoogle(
  types: readonly string[] | undefined,
): LocationCategory | null {
  if (!types?.length) return null;
  const rule = CATEGORY_RULES.find(([match]) => types.some(match));
  return rule?.[1] ?? null;
}

// Google types that make a result an area rather than a point of interest,
// most specific first
const AREA_FEATURE_TYPES: [type: string, PlaceFeatureType][] = [
  ['street_address', 'address'],
  ['premise', 'address'],
  ['route', 'street'],
  ['neighborhood', 'neighborhood'],
  ['sublocality', 'neighborhood'],
  ['postal_code', 'address'],
  ['locality', 'place'],
  ['postal_town', 'place'],
  ['administrative_area_level_2', 'district'],
  ['administrative_area_level_1', 'region'],
  ['country', 'country'],
];

/** 'poi' for a business or landmark, else what kind of area it is */
export function googleFeatureType(
  types: readonly string[] | undefined,
): PlaceFeatureType {
  if (!types?.length) return 'poi';
  if (types.includes('establishment') || types.includes('point_of_interest'))
    return 'poi';
  const match = AREA_FEATURE_TYPES.find(([t]) => types.includes(t));
  return match?.[1] ?? 'poi';
}

/**
 * A Google place ID, as opposed to a Geoapify place_id (hex) or an
 * OpenStreetMap ID ("w314752241"). Google's are base64url-ish ("ChIJ...",
 * "EiQ..."), always with letters outside a-f.
 */
export const GOOGLE_PLACE_ID_PATTERN = /^[A-Za-z0-9_-]{16,300}$/;
const GEOAPIFY_ID_PATTERN = /^(?:[nwr]\d{1,20}|[0-9a-f]{16,256})$/;

/** Which provider a placeId from search belongs to */
export function placeProviderOf(placeId: string): 'google' | 'geoapify' {
  return GEOAPIFY_ID_PATTERN.test(placeId) ? 'geoapify' : 'google';
}

const component = (
  place: GooglePlace,
  type: string,
): GoogleAddressComponent | undefined =>
  place.addressComponents?.find((c) => c.types?.includes(type));

/**
 * The neighbourhood or street a place is in, without the city (#136
 * BUCKET-1, see LocationResponse.area): the most local named area, else the
 * street with its number. Null when it would only repeat the name or city.
 */
export function googleAreaOf(place: GooglePlace, name: string): string | null {
  const city = component(place, 'locality')?.longText;
  const repeats = (value: string) =>
    [name, city].some((v) => v?.trim().toLowerCase() === value.toLowerCase());
  const named = ['neighborhood', 'sublocality_level_1', 'sublocality']
    .map((t) => component(place, t)?.longText?.trim())
    .find((v): v is string => !!v && !repeats(v));
  if (named) return named;
  const street = component(place, 'route')?.shortText?.trim();
  if (!street || repeats(street)) return null;
  const number = component(place, 'street_number')?.longText?.trim();
  return number ? `${street} ${number}` : street;
}

export function toProviderPlaceFromGoogle(
  place: GooglePlace,
): ProviderPlace | null {
  const name = place.displayName?.text?.trim();
  if (!name || !place.location) return null;
  const country = component(place, 'country')?.shortText;
  return {
    kind: 'place',
    placeId: place.id,
    name,
    latitude: place.location.latitude,
    longitude: place.location.longitude,
    address: place.formattedAddress ?? null,
    city:
      component(place, 'locality')?.longText ??
      component(place, 'postal_town')?.longText ??
      null,
    region: component(place, 'administrative_area_level_1')?.longText ?? null,
    countryCode:
      country && /^[A-Z]{2}$/i.test(country) ? country.toUpperCase() : null,
    area: googleAreaOf(place, name),
    category: categoryFromGoogle(place.types),
  };
}

type Prediction = NonNullable<
  NonNullable<
    GoogleAutocompleteResponse['suggestions']
  >[number]['placePrediction']
>;

/** An autocomplete row. Autocomplete has no coordinates: details has them. */
export function toSuggestionFromGoogle(p: Prediction): PlaceSuggestion | null {
  const name = p.structuredFormat?.mainText?.text ?? p.text?.text;
  if (!name) return null;
  return {
    placeId: p.placeId,
    name,
    description: p.structuredFormat?.secondaryText?.text ?? null,
    featureType: googleFeatureType(p.types),
    latitude: null,
    longitude: null,
    category: categoryFromGoogle(p.types),
  };
}

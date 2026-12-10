// Location contracts (docs/architecture/locations.md).

/** A place's average star rating, from posts there in published trips */
export type LocationRating = {
  /** Rounded to one decimal */
  average: number;
  count: number;
};

/**
 * 'google': a shared point of interest from place search (Google Places,
 * LOC-6 #261); providerPlaceId is Google's place ID. 'geoapify': a shared
 * place from Geoapify (OpenStreetMap data, LOC-4 #217): cities and countries,
 * and points of interest from before LOC-6. 'custom': a pin a user dropped (#94 LOC-2), which
 * belongs to one post or story. 'mapbox': rows from before LOC-4, until the
 * staging cleanup re-resolves or deletes them; nothing creates new ones.
 */
export type LocationProvider = 'google' | 'geoapify' | 'custom' | 'mapbox';

/**
 * What kind of place it is (MAP-2 #46). Set when the place is first created
 * on Yuji, prefilled from the provider's category mapped to these four, and
 * never changed after that.
 */
export type LocationCategory = 'food' | 'hotels' | 'sightseeing' | 'activities';

/** A locations row, as returned on posts, stories and POST /api/locations/resolve */
export type LocationResponse = {
  id: string;
  provider: LocationProvider;
  /** The place's ID at the provider (for geoapify, an OpenStreetMap ID such as
   * "w314752241"), or a generated id for a custom pin */
  providerPlaceId: string;
  /** For a custom pin, the name the user typed. For a Google place it isn't
   * stored (LOC-7 #262): the API fills it in from Google when it answers. */
  name: string;
  address: string | null;
  /** null only for a Google place whose coordinates couldn't be refreshed
   * within 30 days, Google's limit for keeping them (LOC-7 #262). Such a
   * place is off the map and out of distance search until it's resolved
   * again. */
  latitude: number | null;
  longitude: number | null;
  city: string | null;
  region: string | null;
  countryCode: string | null;
  /** The neighbourhood or street the place is in, without the city, e.g.
   * "Belém" or "R. de Belém 84-92". Shown under the name on bucket and saved
   * place rows. From the provider when the place is first resolved; null for
   * custom pins, places resolved before it existed, or when the provider has
   * none. */
  area: string | null;
  /** null for places created before categories existed, or sent without one */
  category: LocationCategory | null;
  /** null until a post in a published trip rates the place */
  rating: LocationRating | null;
  /** Set (true) on a Google place Google no longer knows (LOC-7 #262). Its
   * posts keep working; the app shows "Place no longer available". */
  unavailable?: true;
  /** In post, trip and search responses: saved in My Places or a Bucket of
   * a trip the viewer owns or has joined. Always false for custom pins.
   * Omitted by endpoints that do not load viewer save state. */
  savedByMe?: boolean;
};

/** A location that's on the map, so it has coordinates (map pins) */
export type PinnedLocation = LocationResponse & { latitude: number; longitude: number };

/**
 * What kind of thing a search result is, for how far the map zooms to it.
 * 'place' is a city or town.
 */
export type PlaceFeatureType =
  | 'poi'
  | 'address'
  | 'street'
  | 'neighborhood'
  | 'place'
  | 'district'
  | 'region'
  | 'country';

/** GET /api/places/autocomplete: what to search for */
export type PlaceSearchScope =
  /** Points of interest (restaurants, sights, hotels), the default */
  | 'poi'
  /** Cities, regions and countries, for a trip's destination */
  | 'area';

/**
 * Query of GET /api/places/autocomplete. A poi search should be scoped by a
 * map viewport (west, south, east, north), a circle (latitude, longitude,
 * radiusKm) or a country, or same-named places on other continents can win.
 */
export type PlaceAutocompleteQuery = {
  /** At least 2 characters */
  q: string;
  scope?: PlaceSearchScope;
  /** Only places of this category (the map search's category chips) */
  category?: LocationCategory;
  west?: number;
  south?: number;
  east?: number;
  north?: number;
  latitude?: number;
  longitude?: number;
  /** 1-1000 */
  radiusKm?: number;
  /** ISO 3166-1 alpha-2 */
  countryCode?: string;
  /**
   * The same token for every keystroke of one search and the details call
   * that ends it (Google autocomplete sessions, LOC-6 #261), so the
   * keystrokes aren't billed one by one. Up to 36 URL-safe characters, e.g.
   * a UUID.
   */
  sessionToken?: string;
};

/** One row of place search results (GET /api/places/autocomplete) */
export type PlaceSuggestion = {
  /** Pass to GET /api/places/details or POST /api/locations/resolve */
  placeId: string;
  name: string;
  /** e.g. "Sintra, Lisbon, Portugal" */
  description: string | null;
  featureType: PlaceFeatureType;
  /** null for points of interest from Google, whose autocomplete has no
   * coordinates: GET /api/places/details has them */
  latitude: number | null;
  longitude: number | null;
  category: LocationCategory | null;
};

/**
 * A place from the provider that may not be on Yuji yet: GET
 * /api/places/details and GET /api/places/category. placeId is the stable ID
 * a locations row stores as providerPlaceId once it's resolved.
 */
export type ProviderPlace = {
  kind: 'place';
  placeId: string;
  name: string;
  latitude: number;
  longitude: number;
  address: string | null;
  city: string | null;
  region: string | null;
  countryCode: string | null;
  /** See LocationResponse.area */
  area: string | null;
  category: LocationCategory | null;
};

/** GET /api/places/category: up to 20 places of one category in a map box */
export type PlaceCategoryQuery = {
  category: LocationCategory;
  west: number;
  south: number;
  east: number;
  north: number;
};

/** GET /api/places/geocode?q=: where a trip's destination text is */
export type GeocodeResponse = {
  /** null when nothing matches */
  point: {
    latitude: number;
    longitude: number;
    featureType: PlaceFeatureType;
    countryCode: string | null;
  } | null;
};

/** Body of POST /api/locations/resolve */
export type ResolveLocationRequest =
  | {
      /**
       * A place from search. The API looks it up at the provider by placeId
       * and stores what the provider returns, not what the app sent.
       */
      kind: 'place';
      placeId: string;
      /** Only used when this request creates the row (first write wins).
       * Defaults to the provider's category. */
      category?: LocationCategory | null;
      /** The autocomplete session the place was picked from (see
       * PlaceAutocompleteQuery.sessionToken), which this ends */
      sessionToken?: string;
    }
  | {
      kind: 'custom';
      name: string;
    }
  | {
      /** A dropped pin. Always creates a new row, never reused. */
      kind: 'pin';
      /** 1-100 characters, the same rule as a custom name */
      name: string;
      latitude: number;
      longitude: number;
      category?: LocationCategory | null;
    };

/**
 * A place from search resolves to a shared locations row, and a dropped pin
 * to a new custom row; either goes on the post or story as locationId. A
 * custom name isn't stored; it goes on the post or story as
 * customLocationName.
 */
export type ResolveLocationResponse =
  | { kind: 'place'; location: LocationResponse }
  | { kind: 'pin'; location: LocationResponse }
  | { kind: 'custom'; name: string };

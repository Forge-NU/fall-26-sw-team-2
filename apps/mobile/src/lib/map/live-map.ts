// The live map's rules (MAP-3 #47) that don't need React, so node --test can
// import them: viewports, the Around card's wording and Mapbox categories.
// The API side is in docs/architecture/map.md.
import type {
  LocationCategory,
  LocationRating,
  MapAudience,
  MapBounds,
  MapPin,
  MapTotals,
} from 'shared-types';

export interface LatLng {
  latitude: number;
  longitude: number;
}

export interface MapRegion extends LatLng {
  latitudeDelta: number;
  longitudeDelta: number;
}

/** The Friends ▾ menu, in order. Global sends 'everyone'. */
export const AUDIENCE_OPTIONS: { value: MapAudience; label: string }[] = [
  { value: 'me', label: 'Me' },
  { value: 'friends', label: 'Friends' },
  { value: 'everyone', label: 'Global' },
];

export const DEFAULT_AUDIENCE: MapAudience = 'friends';

export function audienceLabel(audience: MapAudience): string {
  return AUDIENCE_OPTIONS.find((o) => o.value === audience)?.label ?? 'Friends';
}

/** The category chips, in order */
export const CATEGORY_OPTIONS: { value: LocationCategory; label: string }[] = [
  { value: 'food', label: 'Food' },
  { value: 'hotels', label: 'Hotels' },
  { value: 'sightseeing', label: 'Sightseeing' },
  { value: 'activities', label: 'Activities' },
];

export function categoryLabel(category: LocationCategory): string {
  return CATEGORY_OPTIONS.find((o) => o.value === category)?.label ?? '';
}

/** The whole world, where the map starts without the user's location */
export const WORLD_REGION: MapRegion = { latitude: 20, longitude: 0, latitudeDelta: 140, longitudeDelta: 360 };

const clampLat = (lat: number) => Math.max(-90, Math.min(90, lat));

/** Wraps a longitude into -180..180 */
export function wrapLongitude(lng: number): number {
  if (lng >= -180 && lng <= 180) return lng;
  const wrapped = ((((lng + 180) % 360) + 360) % 360) - 180;
  // 180 and -180 are the same meridian; keep 180 for an east edge
  return wrapped === -180 && lng > 0 ? 180 : wrapped;
}

/**
 * The box a map region shows, for GET /api/map/pins. west > east when it
 * crosses the antimeridian. A region at least a whole globe wide is -180..180.
 */
export function regionToBounds(region: MapRegion): MapBounds {
  const north = clampLat(region.latitude + region.latitudeDelta / 2);
  const south = clampLat(region.latitude - region.latitudeDelta / 2);
  if (region.longitudeDelta >= 360) return { north, south, east: 180, west: -180 };
  return {
    north,
    south,
    west: wrapLongitude(region.longitude - region.longitudeDelta / 2),
    east: wrapLongitude(region.longitude + region.longitudeDelta / 2),
  };
}

/**
 * Snaps the bounds outward to a grid sized to the viewport (a power of two,
 * about an eighth of its height), so small pans and the map settling a pixel
 * off reuse the same request and its cache.
 */
export function roundBounds(bounds: MapBounds): MapBounds {
  const height = Math.max(bounds.north - bounds.south, 1e-6);
  const step = 2 ** Math.ceil(Math.log2(height / 8));
  const down = (v: number) => Math.floor(v / step) * step;
  const up = (v: number) => Math.ceil(v / step) * step;
  const crosses = bounds.west > bounds.east;
  const west = Math.max(-180, down(bounds.west));
  const east = Math.min(180, up(bounds.east));
  // Rounding outward can make a box wider than the world; then show it all
  if (!crosses && east - west >= 360) {
    return { north: Math.min(90, up(bounds.north)), south: Math.max(-90, down(bounds.south)), east: 180, west: -180 };
  }
  return {
    north: Math.min(90, up(bounds.north)),
    south: Math.max(-90, down(bounds.south)),
    west,
    east,
  };
}

/** A region that shows these bounds, for zooming into a cluster */
export function regionForBounds(bounds: MapBounds, padding = 1.4): MapRegion {
  const width = bounds.west > bounds.east ? bounds.east + 360 - bounds.west : bounds.east - bounds.west;
  const latitudeDelta = Math.max((bounds.north - bounds.south) * padding, 0.005);
  const longitudeDelta = Math.max(width * padding, 0.005);
  return {
    latitude: (bounds.north + bounds.south) / 2,
    longitude: wrapLongitude(bounds.west + width / 2),
    latitudeDelta,
    longitudeDelta,
  };
}

/** How far to zoom for a real-world place, by its Mapbox feature type */
export function deltaForFeature(type: string | undefined): number {
  switch (type) {
    case 'country':
      return 14;
    case 'region':
      return 4;
    case 'district':
      return 1;
    case 'place':
    case 'locality':
      return 0.15;
    case 'neighborhood':
      return 0.04;
    default:
      return 0.02; // a point of interest, address or street
  }
}

/**
 * The most common city among the visible place pins, by number of places
 * (then posts), or null when none of them has one (clusters have no city).
 */
export function mostCommonCity(pins: MapPin[]): string | null {
  const counts = new Map<string, { places: number; posts: number }>();
  for (const pin of pins) {
    if (pin.kind !== 'place' || !pin.location.city) continue;
    const entry = counts.get(pin.location.city) ?? { places: 0, posts: 0 };
    entry.places += 1;
    entry.posts += pin.postCount;
    counts.set(pin.location.city, entry);
  }
  let best: string | null = null;
  let bestEntry = { places: 0, posts: 0 };
  for (const [city, entry] of counts) {
    if (entry.places > bestEntry.places || (entry.places === bestEntry.places && entry.posts > bestEntry.posts)) {
      best = city;
      bestEntry = entry;
    }
  }
  return best;
}

/** "Around Lisbon", or "Around here" */
export function aroundTitle(pins: MapPin[]): string {
  const city = mostCommonCity(pins);
  return city ? `Around ${city}` : 'Around here';
}

const formatNumber = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1).replace(/\.0$/, '')}k` : String(n));

const FROM: Record<MapAudience, string> = { me: 'from you', friends: 'from friends', everyone: 'from travelers' };

const CATEGORY_NOUN: Record<LocationCategory, [one: string, many: string]> = {
  food: ['food place', 'food places'],
  hotels: ['hotel', 'hotels'],
  sightseeing: ['sightseeing spot', 'sightseeing spots'],
  activities: ['activity', 'activities'],
};

/**
 * The Around card's second line: "15 travel logs from friends", or with a
 * category, "3 food places from friends".
 */
export function aroundSubtitle(audience: MapAudience, category: LocationCategory | null, totals: MapTotals): string {
  if (category) {
    const [one, many] = CATEGORY_NOUN[category];
    const n = totals.locationCount;
    if (n === 0) return `No ${many} ${FROM[audience]} here yet`;
    return `${formatNumber(n)} ${n === 1 ? one : many} ${FROM[audience]}`;
  }
  const n = totals.postCount;
  if (n === 0) return audience === 'me' ? 'You haven’t logged anything here yet' : `No travel logs ${FROM[audience]} here yet`;
  return `${formatNumber(n)} travel ${n === 1 ? 'log' : 'logs'} ${FROM[audience]}`;
}

/** The place sheet's rating line: "4.6 · 12 friend ratings", "4.6 · 3 ratings" */
export function ratingLine(audience: MapAudience, rating: LocationRating): string {
  const kind = audience === 'friends' ? 'friend rating' : 'rating';
  return `${rating.average.toFixed(1)} · ${formatNumber(rating.count)} ${kind}${rating.count === 1 ? '' : 's'}`;
}

/** "18 saves · 6 reviews" */
export function personStats(saveCount: number, reviewCount: number): string {
  return `${formatNumber(saveCount)} ${saveCount === 1 ? 'save' : 'saves'} · ${formatNumber(reviewCount)} ${reviewCount === 1 ? 'review' : 'reviews'}`;
}

/** "1.2k saves" under a photo */
export function savesLabel(n: number): string {
  return `${formatNumber(n)} ${n === 1 ? 'save' : 'saves'}`;
}

/**
 * The line under a place's name. A dropped pin says so; otherwise the
 * category and city ("Food · Lisbon"), or the address for a place nobody has
 * categorized.
 */
export function placeSubtitle(place: {
  provider: string;
  category: LocationCategory | null;
  city: string | null;
  address: string | null;
}): string {
  if (place.provider === 'custom') return 'Dropped pin';
  if (place.category) return [categoryLabel(place.category), place.city].filter(Boolean).join(' · ');
  return place.address ?? place.city ?? '';
}

// Mapbox Search Box /category ids for places not yet on Yuji. restaurant and
// lodging are confirmed in Mapbox's docs; tourist_attraction and entertainment
// still need checking against GET /list/category with a token.
export const MAPBOX_CATEGORY: Record<LocationCategory, string> = {
  food: 'restaurant',
  hotels: 'lodging',
  sightseeing: 'tourist_attraction',
  activities: 'entertainment',
};

// Mapbox poi_category_ids that map to the app's four, for the category a new
// place gets when it's first posted or saved (map.md "Categories")
const POI_CATEGORIES: Record<LocationCategory, string[]> = {
  food: ['food_and_drink', 'food', 'restaurant', 'cafe', 'coffee', 'coffee_shop', 'bakery', 'bar', 'pub', 'fast_food', 'ice_cream'],
  hotels: ['lodging', 'hotel', 'motel', 'hostel', 'bed_and_breakfast', 'guest_house', 'resort'],
  sightseeing: ['tourist_attraction', 'landmark', 'monument', 'museum', 'art_gallery', 'historic_site', 'castle', 'church', 'viewpoint', 'park', 'garden'],
  activities: ['entertainment', 'sports', 'stadium', 'amusement_park', 'theme_park', 'zoo', 'aquarium', 'nightlife', 'theater', 'cinema', 'beach', 'outdoors'],
};

/** The app category for a Mapbox POI's poi_category_ids, or null if none match */
export function categoryFromMapbox(poiCategoryIds: string[] | undefined): LocationCategory | null {
  if (!poiCategoryIds?.length) return null;
  for (const id of poiCategoryIds) {
    for (const option of CATEGORY_OPTIONS) {
      if (POI_CATEGORIES[option.value].includes(id)) return option.value;
    }
  }
  return null;
}

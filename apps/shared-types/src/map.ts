import type { LocationCategory, LocationRating, LocationResponse } from './locations.js';

// The map (MAP-2 #46). Endpoints, limits and rules: docs/architecture/map.md.
// Only posts in published trips are on the map, except your own drafts on your
// own map (userId=<you> or audience=me). Posts with only a custom name, or no
// location, have no coordinates and are never on it.

/**
 * Whose posts count. 'everyone' (the default) is every published post;
 * 'friends' is posts by people you follow; 'me' is your own, the same as
 * userId=<you>. The app's menu calls 'everyone' Global.
 */
export type MapAudience = 'everyone' | 'friends' | 'me';

/** Filters shared by the pins and the location detail endpoints */
export interface MapFilterQuery {
  audience?: MapAudience;
  /** Only this person's posts (MAP-4 #95, a traveler's map) */
  userId?: string;
  /**
   * Pins only: places in this category. The location pages accept it and
   * ignore it, so the app can send the tapped pin's filters unchanged.
   */
  category?: LocationCategory;
}

/**
 * GET /api/map/pins. Degrees. west > east means the viewport crosses the
 * antimeridian.
 */
export interface MapPinsQuery extends MapFilterQuery {
  north: number;
  south: number;
  east: number;
  west: number;
}

/** A box to zoom the map to. west > east when it crosses the antimeridian. */
export interface MapBounds {
  north: number;
  south: number;
  east: number;
  west: number;
}

/** One place with posts in view */
export interface MapPlacePin {
  kind: 'place';
  /** location.rating is the stored all-time rating; use the pin's rating below */
  location: LocationResponse;
  /** Posts here that match the filters */
  postCount: number;
  /**
   * From the posts that match the filters: the stored totals for 'everyone'
   * without userId, otherwise computed from just those posts. null if none
   * of them is rated.
   */
  rating: LocationRating | null;
}

/** Several places in one grid cell, when the viewport has too many to show */
export interface MapClusterPin {
  kind: 'cluster';
  /** Stable for the same cell at the same zoom, for React keys */
  id: string;
  /** The average position of its places */
  latitude: number;
  longitude: number;
  locationCount: number;
  postCount: number;
  /** All the rated posts in the cluster, combined */
  rating: LocationRating | null;
  /** Zoom here to split it up */
  bounds: MapBounds;
}

export type MapPin = MapPlacePin | MapClusterPin;

/** Everything in view that matches the filters, for the Around card */
export interface MapTotals {
  locationCount: number;
  postCount: number;
}

/** GET /api/map/pins: at most MAX_MAP_PINS (300) pins */
export interface MapPinsResponse {
  pins: MapPin[];
  /** true when the places went over the cap and came back as clusters */
  clustered: boolean;
  totals: MapTotals;
}

/**
 * GET /api/locations/:id (with the MapFilterQuery params) and
 * GET /api/locations/lookup?mapboxId=. rating and postCount follow the
 * filters, the same way a pin's do.
 */
export type LocationDetailResponse = LocationResponse & {
  postCount: number;
};

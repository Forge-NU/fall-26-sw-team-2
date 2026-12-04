// Where the location picker's place search looks (LOC-4 #217). Every search
// is scoped, or same-named places on other continents can win: the trip's
// destination (a country searches the whole country, a region or city a
// circle around it), then the trip's latest post with a place, then where the
// user is. A story without a trip goes straight to the user.
import type { PostResponse } from 'shared-types';

import type { GeocodedPoint, SearchArea } from '@/api/locations';
import { latestPostPoint, type LatLng, type PinStartTrip } from '@/lib/pin-start';

// Wide enough for day trips from a city (Sintra from Lisbon is 25 km)
export const CITY_RADIUS_KM = 60;
const REGION_RADIUS_KM = 250;

export type SearchAreaSources = {
  // null when the text doesn't match a place
  geocode: (text: string) => Promise<GeocodedPoint | null>;
  tripPosts: (tripId: string) => Promise<Pick<PostResponse, 'visitedOn' | 'createdAt' | 'location'>[]>;
  // null without location permission. Never asks for it.
  devicePosition: () => Promise<LatLng | null>;
};

const circle = (point: LatLng, radiusKm = CITY_RADIUS_KM): SearchArea => ({
  kind: 'circle',
  latitude: point.latitude,
  longitude: point.longitude,
  radiusKm,
});

/** The search area for a geocoded destination */
export function areaForDestination(point: GeocodedPoint): SearchArea {
  if (point.featureType === 'country' && point.countryCode) {
    return { kind: 'country', countryCode: point.countryCode };
  }
  if (point.featureType === 'region' || point.featureType === 'district') return circle(point, REGION_RADIUS_KM);
  return circle(point);
}

// Any step that throws or comes back empty falls through to the next one.
// null when there's nothing to go on; the search is then unscoped.
export async function chooseSearchArea(
  trip: PinStartTrip | null,
  sources: SearchAreaSources,
): Promise<SearchArea | null> {
  if (trip) {
    const destination = trip.destination.trim();
    if (destination) {
      const point = await sources.geocode(destination).catch(() => null);
      if (point) return areaForDestination(point);
    }
    const posts = await sources.tripPosts(trip.id).catch(() => []);
    const latest = latestPostPoint(posts);
    if (latest) return circle(latest);
  }
  const device = await sources.devicePosition().catch(() => null);
  return device ? circle(device) : null;
}

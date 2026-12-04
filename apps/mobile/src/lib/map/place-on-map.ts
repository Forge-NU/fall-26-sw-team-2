import { router } from 'expo-router';

/**
 * A place's sheet on the Maps tab (MAP-3 #47), from a Saved place or a Bucket
 * row. `at` makes every tap a new request, so the same place opens again.
 */
export function openPlaceOnMap(locationId: string) {
  router.navigate({ pathname: '/maps', params: { placeId: locationId, at: String(Date.now()) } });
}

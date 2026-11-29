import { router } from 'expo-router';

/**
 * A profile's Map button (MAP-4 #95): the Maps tab, filtered to this person.
 * `at` makes every tap a new request, so it applies again after the chip's ✕.
 */
export function openTravelerMap(userId: string) {
  router.navigate({ pathname: '/maps', params: { traveler: userId, at: String(Date.now()) } });
}

import type { TripResponse } from 'shared-types';

import { queryKeys } from '@/api/query-keys';
import { fetchAllTripPosts } from '@/api/posts';
import { getTrip } from '@/api/trips';
import { engagementKeys, findEverywhere, removeTripEverywhere, updateEverywhere } from '@/lib/engagement-cache';
import { queryClient } from '@/lib/query-client';

// Trip edits, publishes and deletes show on every screen that has the trip
// (#189): the owner's lists, the feed, Saved, search, the stories bar and
// notifications. Like post-cache.ts for posts.

/**
 * Puts the server's copy of a created, edited or published trip in every
 * cached query that holds it, then refreshes what's built from it. The save
 * state stays as it is, since a toggle may still be on its way.
 */
export function storeTrip(trip: TripResponse) {
  queryClient.setQueryData(queryKeys.trip(trip.id), trip);
  for (const query of queryClient.getQueryCache().findAll()) {
    const data = query.state.data;
    const next = updateEverywhere(data, 'trip', trip.id, (item: TripResponse) => ({
      ...trip,
      saveCount: item.saveCount,
      savedByMe: item.savedByMe,
    }));
    if (next !== data) queryClient.setQueryData(query.queryKey, next);
  }
  void queryClient.invalidateQueries({ queryKey: queryKeys.userTrips(trip.owner.id) });
  void queryClient.invalidateQueries({ queryKey: queryKeys.activeTrips });
  void queryClient.invalidateQueries({ queryKey: queryKeys.planningTrips });
  // Publishing adds it to followers' feeds and search; any edit can change
  // what a card, a result, a story's trip line or a notification shows
  void queryClient.invalidateQueries({ queryKey: queryKeys.feeds });
  void queryClient.invalidateQueries({ queryKey: ['search'] });
  void queryClient.invalidateQueries({ queryKey: queryKeys.storiesFeed });
  void queryClient.invalidateQueries({ queryKey: queryKeys.notifications });
}

/**
 * Drops a deleted trip, its feed card and its posts from every list, then
 * refreshes what was built from them. The trip's own query is left to
 * garbage-collect, since refetching it while the trip page is still mounted
 * would get a 404.
 */
export function forgetDeletedTrip(tripId: string, ownerId: string) {
  for (const query of queryClient.getQueryCache().findAll()) {
    const data = query.state.data;
    const next = removeTripEverywhere(data, tripId);
    if (next !== data) queryClient.setQueryData(query.queryKey, next);
  }
  void queryClient.invalidateQueries({ queryKey: queryKeys.userTrips(ownerId) });
  void queryClient.invalidateQueries({ queryKey: queryKeys.userPosts(ownerId) });
  void queryClient.invalidateQueries({ queryKey: queryKeys.activeTrips });
  void queryClient.invalidateQueries({ queryKey: queryKeys.planningTrips });
  void queryClient.invalidateQueries({ queryKey: queryKeys.feeds });
  // Its stories go with it, and so do notifications about it
  void queryClient.invalidateQueries({ queryKey: queryKeys.storiesFeed });
  void queryClient.invalidateQueries({ queryKey: queryKeys.notifications });
  void queryClient.invalidateQueries({ queryKey: queryKeys.unreadNotifications });
  // Already removed from these; refetched next time for their counts
  void queryClient.invalidateQueries({ queryKey: engagementKeys.saved, refetchType: 'none' });
  void queryClient.invalidateQueries({ queryKey: ['search'], refetchType: 'none' });
  // Its posts were pins on the map and ratings on their places
  void queryClient.invalidateQueries({ queryKey: ['map'] });
  void queryClient.invalidateQueries({ queryKey: ['locations'] });
}

/**
 * A copy of the trip the app already has from another screen (a feed card,
 * a profile grid, Saved, search), freshest first, so the trip page can show
 * its header while its own request runs (DATA-1). Only a copy with `myRole`
 * counts: without it the page can't tell whether to show the Bucket and the
 * owner's buttons, and they'd pop in once the trip loads.
 */
export function findCachedTrip(id: string): TripResponse | undefined {
  const own = queryKeys.trip(id);
  const queries = queryClient
    .getQueryCache()
    .findAll()
    .filter((query) => query.state.data !== undefined && query.queryHash !== JSON.stringify(own))
    .sort((a, b) => b.state.dataUpdatedAt - a.state.dataUpdatedAt);
  for (const query of queries) {
    const trip = findEverywhere<TripResponse>(query.state.data, 'trip', id);
    if (trip && trip.myRole !== undefined) return trip;
  }
  return undefined;
}

/**
 * Starts loading a trip the moment a finger lands on its card, so the page
 * has a head start on the push (DATA-1). Does nothing while the cached copy
 * is still fresh. The page reads the same queries, so nothing loads twice.
 */
export function prefetchTrip(id: string) {
  void queryClient.prefetchQuery({ queryKey: queryKeys.trip(id), queryFn: () => getTrip(id) });
  void queryClient.prefetchQuery({
    queryKey: queryKeys.tripPosts(id),
    queryFn: () => fetchAllTripPosts(id),
  });
}

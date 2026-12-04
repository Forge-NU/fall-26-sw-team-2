// STAND-IN for APP-1 (#30): uses React Query directly until its data layer lands.
import { useMutation, useQuery } from '@tanstack/react-query';
import type { CreateTripRequest, PostResponse, TripResponse, UpdateTripRequest } from 'shared-types';

import { getTripPosts } from '@/api/posts';
import { listUserTrips } from '@/api/profiles';
import { queryKeys } from '@/api/query-keys';
import { createTrip, deleteTrip, getTrip, publishTrip, updateTrip } from '@/api/trips';
import { useInfiniteList } from '@/hooks/use-infinite-list';
import { useCurrentUser } from '@/lib/current-user';
import { forgetDeletedTrip, storeTrip } from '@/lib/trip-cache';

// `enabled: false` for a screen that only sometimes needs the trip, like the
// post composer when the trip isn't in the loaded pages (#152)
export function useTrip(id: string, { enabled = true }: { enabled?: boolean } = {}) {
  return useQuery({ queryKey: queryKeys.trip(id), queryFn: () => getTrip(id), enabled });
}

// Every page of a trip's posts. Shared by useTripPosts and anything that reads
// the same cache entry with queryClient.fetchQuery.
export async function fetchAllTripPosts(tripId: string): Promise<PostResponse[]> {
  const items: PostResponse[] = [];
  let cursor: string | null = null;
  do {
    const page = await getTripPosts(tripId, cursor);
    items.push(...page.items);
    cursor = page.nextCursor;
  } while (cursor);
  return items;
}

// The trip page groups posts by day, so it loads every page up front
export function useTripPosts(tripId: string) {
  return useQuery({
    queryKey: queryKeys.tripPosts(tripId),
    queryFn: () => fetchAllTripPosts(tripId),
  });
}

// Your trips a page at a time, newest start date first (#152). The same cache
// entry as your profile grid, so the post composer's picker and the grid
// load and refresh together.
export function useMyTripPages() {
  const user = useCurrentUser();
  return useInfiniteList<TripResponse>({
    queryKey: queryKeys.userTripPages(user.id),
    fetchPage: (cursor, signal) => listUserTrips(user.id, cursor, signal),
  });
}

export function useCreateTrip() {
  return useMutation({
    // The screen shows the error itself, so skip the global toast
    meta: { toast: false },
    mutationFn: (body: CreateTripRequest) => createTrip(body),
    onSuccess: storeTrip,
  });
}

export function useUpdateTrip(id: string) {
  return useMutation({
    meta: { toast: false },
    mutationFn: (body: UpdateTripRequest) => updateTrip(id, body),
    onSuccess: storeTrip,
  });
}

export function usePublishTrip(id: string) {
  return useMutation({
    meta: { toast: false },
    mutationFn: () => publishTrip(id),
    onSuccess: storeTrip,
  });
}

// Drops the trip, its feed card and its posts from every cached list right
// away (#189), so no screen keeps showing it. See forgetDeletedTrip.
export function useDeleteTrip(id: string) {
  const user = useCurrentUser();
  return useMutation({
    meta: { toast: false },
    mutationFn: () => deleteTrip(id),
    onSuccess: () => forgetDeletedTrip(id, user.id),
  });
}

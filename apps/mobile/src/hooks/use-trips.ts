// STAND-IN for APP-1 (#30): uses React Query directly until its data layer lands.
import { useMutation, useQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import type {
  CreateTripRequest,
  PaginatedResponse,
  PostResponse,
  TripResponse,
  UpdateTripRequest,
} from 'shared-types';

import { getTripPosts } from '@/api/posts';
import { listUserTrips } from '@/api/profiles';
import { queryKeys } from '@/api/query-keys';
import { createTrip, deleteTrip, getTrip, publishTrip, updateTrip } from '@/api/trips';
import { useInfiniteList } from '@/hooks/use-infinite-list';
import { useCurrentUser } from '@/lib/current-user';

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

// Puts the fresh trip in the cache and refreshes every list that shows it
function useStoreTrip() {
  const queryClient = useQueryClient();
  const user = useCurrentUser();
  return (trip: TripResponse) => {
    queryClient.setQueryData(queryKeys.trip(trip.id), trip);
    void queryClient.invalidateQueries({ queryKey: queryKeys.userTrips(user.id) });
    void queryClient.invalidateQueries({ queryKey: queryKeys.activeTrips });
  };
}

export function useCreateTrip() {
  const storeTrip = useStoreTrip();
  return useMutation({
    // The screen shows the error itself, so skip the global toast
    meta: { toast: false },
    mutationFn: (body: CreateTripRequest) => createTrip(body),
    onSuccess: storeTrip,
  });
}

export function useUpdateTrip(id: string) {
  const storeTrip = useStoreTrip();
  return useMutation({
    meta: { toast: false },
    mutationFn: (body: UpdateTripRequest) => updateTrip(id, body),
    onSuccess: storeTrip,
  });
}

export function usePublishTrip(id: string) {
  const storeTrip = useStoreTrip();
  return useMutation({
    meta: { toast: false },
    mutationFn: () => publishTrip(id),
    onSuccess: storeTrip,
  });
}

// Drops the trip from cached lists right away, so the profile grid updates
// without a manual refresh. The trip's own query is left to garbage-collect,
// since removing it while the trip page is still mounted would refetch a 404.
export function useDeleteTrip(id: string) {
  const queryClient = useQueryClient();
  const user = useCurrentUser();
  return useMutation({
    meta: { toast: false },
    mutationFn: () => deleteTrip(id),
    onSuccess: () => {
      queryClient.setQueryData<InfiniteData<PaginatedResponse<TripResponse>, string | null>>(
        queryKeys.userTripPages(user.id),
        (data) =>
          data && {
            ...data,
            pages: data.pages.map((page) => ({
              ...page,
              items: page.items.filter((trip) => trip.id !== id),
            })),
          },
      );
      void queryClient.invalidateQueries({ queryKey: queryKeys.userTrips(user.id) });
      // Its posts go with it
      void queryClient.invalidateQueries({ queryKey: queryKeys.userPosts(user.id) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.activeTrips });
    },
  });
}

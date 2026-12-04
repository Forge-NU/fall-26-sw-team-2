import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { BucketItemResponse } from 'shared-types';

import { listBucket, removeBucketItem, updateBucketItem } from '@/api/bucket';
import { queryKeys } from '@/api/query-keys';
import { useInfiniteList } from '@/hooks/use-infinite-list';
import { leftBucket, withNote, withoutItem, withRestoredItem, type BucketPages } from '@/lib/bucket';
import { placeKeys } from '@/lib/places/save-state';

/**
 * A trip's bucket, newest first, a page at a time. Members only (404 for
 * anyone else), so the trip page only asks once it knows you're on the trip.
 * The Save sheet (#139) refreshes the same key after adding a place.
 */
export function useBucket(tripId: string, enabled = true) {
  return useInfiniteList<BucketItemResponse>({
    queryKey: placeKeys.bucket(tripId),
    fetchPage: (cursor, signal) => listBucket(tripId, cursor, signal),
    enabled,
  });
}

/**
 * Edits the note on a place you added. The new note shows at once and the
 * old one comes back, with the error toast, if the request fails.
 */
export function useEditBucketNote(tripId: string) {
  const queryClient = useQueryClient();
  const key = placeKeys.bucket(tripId);
  return useMutation({
    mutationFn: ({ item, note }: { item: BucketItemResponse; note: string | null }) =>
      updateBucketItem(item.id, { note }),
    onMutate: async ({ item, note }) => {
      await queryClient.cancelQueries({ queryKey: key, exact: true });
      queryClient.setQueryData<BucketPages>(key, (data) => withNote(data, item.id, note));
    },
    onError: (_error, { item }) => {
      queryClient.setQueryData<BucketPages>(key, (data) => withNote(data, item.id, item.note));
    },
    onSuccess: (saved) => {
      queryClient.setQueryData<BucketPages>(key, (data) => withNote(data, saved.id, saved.note));
    },
  });
}

/**
 * Removes a place: yours, or any place if you own the trip. It leaves the
 * list at once and comes back where it was, with the error toast, if the
 * request fails. Either way the Planning list's counts and the place's +
 * refresh, since it may no longer be saved anywhere.
 */
export function useRemoveBucketItem(tripId: string) {
  const queryClient = useQueryClient();
  const key = placeKeys.bucket(tripId);
  return useMutation({
    mutationFn: (item: BucketItemResponse) => removeBucketItem(item.id),
    onMutate: async (item) => {
      await queryClient.cancelQueries({ queryKey: key, exact: true });
      const previous = queryClient.getQueryData<BucketPages>(key);
      queryClient.setQueryData<BucketPages>(key, (data) => withoutItem(data, item.id));
      return { previous };
    },
    onError: (_error, item, context) => {
      queryClient.setQueryData<BucketPages>(key, (data) => withRestoredItem(data, context?.previous, item));
    },
    onSuccess: (_data, item) => leftBucket(queryClient, item.location.id, tripId),
    onSettled: (_data, _error, item) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.planningTrips });
      void queryClient.invalidateQueries({ queryKey: placeKeys.sheet(item.location.id) });
    },
  });
}

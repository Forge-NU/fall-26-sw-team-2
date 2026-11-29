import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { TripMembersResponse } from 'shared-types';

import { listTripMembers, removeTripMember } from '@/api/collaboration';
import { queryKeys } from '@/api/query-keys';
import { useCurrentUser } from '@/lib/current-user';
import { withoutMember, withRestored } from '@/lib/invites';

/**
 * Everyone on a trip, the owner first. Members only (404 for anyone else), so
 * the trip page only asks once it knows you're on the trip.
 */
export function useTripMembers(tripId: string, enabled = true) {
  return useQuery({
    queryKey: queryKeys.tripMembers(tripId),
    queryFn: ({ signal }) => listTripMembers(tripId, signal),
    enabled,
  });
}

/**
 * The owner removes a collaborator, or a collaborator passes their own id to
 * leave. They leave the list at once and come back, with the error toast, if
 * the request fails. Both refresh the Planning list. Leaving marks the trip
 * stale instead of refetching it, since it's a 404 for you now.
 */
export function useRemoveMember(tripId: string) {
  const queryClient = useQueryClient();
  const user = useCurrentUser();
  const key = queryKeys.tripMembers(tripId);
  return useMutation({
    mutationFn: (userId: string) => removeTripMember(tripId, userId),
    onMutate: async (userId) => {
      await queryClient.cancelQueries({ queryKey: key, exact: true });
      const previous = queryClient.getQueryData<TripMembersResponse>(key);
      queryClient.setQueryData<TripMembersResponse>(key, (data) => ({ items: withoutMember(data?.items, userId) }));
      return { previous };
    },
    // Only this person comes back, so a removal that went through meanwhile stays
    onError: (_error, userId, context) => {
      queryClient.setQueryData<TripMembersResponse>(key, (data) => ({
        items: withRestored(data?.items, context?.previous?.items, userId),
      }));
    },
    onSettled: (_data, error, userId) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.planningTrips });
      if (userId === user.id && !error) {
        // You left: the trip and its members are a 404 now, so mark them stale
        // without refetching while the page closes. The next visit refetches.
        void queryClient.invalidateQueries({ queryKey: key, refetchType: 'none' });
        void queryClient.invalidateQueries({ queryKey: queryKeys.trip(tripId), refetchType: 'none' });
        return;
      }
      void queryClient.invalidateQueries({ queryKey: key, exact: true });
    },
  });
}

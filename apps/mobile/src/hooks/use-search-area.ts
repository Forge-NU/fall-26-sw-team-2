import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Location from 'expo-location';

import { geocodePlace, type SearchArea } from '@/api/locations';
import { queryKeys } from '@/api/query-keys';
import { fetchAllTripPosts } from '@/hooks/use-trips';
import type { LatLng, PinStartTrip } from '@/lib/pin-start';
import { chooseSearchArea } from '@/lib/search-area';

// A fix from the last half hour is close enough to search around
const LAST_KNOWN_MAX_AGE_MS = 30 * 60 * 1000;

// Only if permission was already given: opening search shouldn't ask
async function devicePosition(): Promise<LatLng | null> {
  const { status } = await Location.getForegroundPermissionsAsync();
  if (status !== Location.PermissionStatus.GRANTED) return null;
  const recent = await Location.getLastKnownPositionAsync({ maxAge: LAST_KNOWN_MAX_AGE_MS });
  return recent?.coords ?? null;
}

/**
 * Where the location picker searches (lib/search-area.ts has the order).
 * `ready` is false while it's being worked out, so the first search is
 * already scoped.
 */
export function useSearchArea(trip: PinStartTrip | null): { area: SearchArea | null; ready: boolean } {
  const queryClient = useQueryClient();
  const result = useQuery({
    queryKey: ['places', 'search-area', trip?.id ?? null, trip?.destination ?? null],
    queryFn: () =>
      chooseSearchArea(trip, {
        geocode: geocodePlace,
        // Same cache entry as the trip page, so it's often already loaded
        tripPosts: (id) =>
          queryClient.fetchQuery({ queryKey: queryKeys.tripPosts(id), queryFn: () => fetchAllTripPosts(id) }),
        devicePosition,
      }),
    staleTime: 30 * 60_000,
    meta: { toast: false },
  });
  return { area: result.data ?? null, ready: !result.isPending };
}

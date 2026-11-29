import { router } from 'expo-router';

import { ApiError } from '@/api/client';
import type { EmptyStateProps } from '@/components/ui/empty-state';
import type { ScreenProps } from '@/components/ui/screen';
import { TRIP_ERROR_FALLBACKS } from '@/lib/trips';

/** Back, or the feed when the trip screen was opened directly (e.g. a shared link). */
export function leaveTrip() {
  if (router.canGoBack()) router.back();
  else router.navigate('/');
}

// A deleted trip (or someone else's draft) can't come back with a retry, so it
// offers Go back instead (TRIP-11a). So does a 400: loading a trip only gets
// one for an id that isn't a UUID (a bad link), which no retry fixes.
export function tripErrorState(error: unknown): Partial<EmptyStateProps> | undefined {
  if (error instanceof ApiError && (error.status === 404 || error.status === 400)) {
    return {
      variant: 'badge',
      icon: 'map-outline',
      title: 'Trip not found',
      description: TRIP_ERROR_FALLBACKS[404],
      action: { title: 'Go back', variant: 'primary', onPress: leaveTrip },
    };
  }
  return undefined;
}

/**
 * `Screen`'s error props for the trip screens: "Trip not found" for a trip
 * that's gone, otherwise the LoadError badge, "Couldn't load this trip" with
 * Try again (TRIP-11b).
 */
export function tripScreenError(
  error: unknown,
): Pick<ScreenProps, 'error' | 'errorWhat' | 'errorState' | 'loadError'> {
  return {
    error,
    errorWhat: 'this trip',
    errorState: tripErrorState(error),
    loadError: { variant: 'badge', icon: 'cloud-offline-outline' },
  };
}

// Client-side versions of the API's trip rules (apps/api/src/trips/trip-rules.ts)
import type { MediaResponse, PostResponse, TripResponse } from 'shared-types';

import type { ErrorFallbacks } from '@/api/client';
import { isDateWithin } from '@/utils/local-date';

// For getErrorMessage, when the API doesn't say what went wrong
export const TRIP_ERROR_FALLBACKS = {
  403: "Only the trip's owner can change it.",
  404: "This trip doesn't exist anymore.",
} satisfies ErrorFallbacks;

// The trip photo when the owner hasn't picked one, the same rule as the API's
// coverImageUrl: the first image of the first post (in trip order), or none
// if that post has only videos
export function defaultTripPhoto(posts: readonly Pick<PostResponse, 'media'>[]): MediaResponse | null {
  return posts[0]?.media.find((media) => media.mediaType === 'image') ?? null;
}

// Draft, and today is within its dates
export function isActiveTrip(
  trip: Pick<TripResponse, 'status' | 'startDate' | 'endDate'>,
  today: string,
): boolean {
  return trip.status === 'draft' && isDateWithin(today, trip.startDate, trip.endDate);
}

// Preselect the active trip that started most recently
export function pickSuggestedTrip(trips: TripResponse[], today: string): TripResponse | null {
  return (
    trips
      .filter((trip) => isActiveTrip(trip, today))
      .sort((a, b) => b.startDate.localeCompare(a.startDate))[0] ?? null
  );
}

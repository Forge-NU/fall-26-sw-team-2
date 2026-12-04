import type { QueryClient } from '@tanstack/react-query';
import type { BucketItemResponse, LocationResponse } from 'shared-types';
import {
  placeKeys,
  canRemoveBucket,
  withPlaceSaved,
  type SaveState,
} from '@/lib/places/save-state';
import type { SaveSheetState } from '@/lib/places/sheet-state';
import { ApiError } from '@/api/client';
import { BUCKET_FULL_MESSAGE } from '@/lib/bucket';

let sequence = 0;

export function createBucketSaveAction(
  client: QueryClient,
  viewerId: string,
  api: {
    items: (tripId: string) => Promise<BucketItemResponse[]>;
    add: (tripId: string, locationId: string) => Promise<unknown>;
    remove: (itemId: string) => Promise<unknown>;
  },
) {
  return async (
    place: LocationResponse,
    tripId: string,
    owner: boolean,
  ): Promise<string | null> => {
    const previous = client.getQueryData<SaveState>(placeKeys.state(place.id));
    if (!previous || previous.pending || place.provider === 'custom')
      return null;
    const requestId = --sequence;
    const active = () =>
      client.getQueryData<SaveState>(placeKeys.state(place.id))?.requestId ===
      requestId;
    const adding = !previous.buckets.includes(tripId);
    const buckets = adding
      ? [...previous.buckets, tripId]
      : previous.buckets.filter((id) => id !== tripId);
    const patch = (saved: boolean) => {
      for (const query of client.getQueryCache().findAll()) {
        const next = withPlaceSaved(query.state.data, place.id, saved);
        if (next !== query.state.data)
          client.setQueryData(query.queryKey, next);
      }
    };
    client.setQueryData(placeKeys.state(place.id), {
      ...previous,
      pending: true,
      requestId,
    });
    let countPatched = false;
    const adjustCount = (delta: number) => {
      client.setQueryData<SaveSheetState>(placeKeys.sheet(place.id), (data) =>
        data && {
          ...data,
          trips: data.trips.map((trip) => trip.id === tripId
            ? { ...trip, bucketCount: Math.max(0, trip.bucketCount + delta) }
            : trip),
        },
      );
    };
    try {
      let item: BucketItemResponse | undefined;
      if (!adding) {
        item = (await api.items(tripId)).find(
          (row) => row.location.id === place.id,
        );
        if (!active()) return null;
        if (item && !canRemoveBucket(item, viewerId, owner)) {
          client.setQueryData(placeKeys.state(place.id), previous);
          return 'Only the person who added this place or the trip owner can remove it.';
        }
      }
      const saved = previous.personal || buckets.length > 0;
      client.setQueryData(placeKeys.state(place.id), {
        ...previous,
        buckets,
        saved,
        pending: true,
        requestId,
      });
      patch(saved);
      adjustCount(adding ? 1 : -1);
      countPatched = true;
      if (adding) await api.add(tripId, place.id);
      else if (item) await api.remove(item.id);
      if (!active()) return null;
      client.setQueryData(placeKeys.state(place.id), {
        ...previous,
        buckets,
        saved,
        pending: false,
        requestId,
      });
      client.setQueryData<SaveSheetState>(
        placeKeys.sheet(place.id),
        (data) =>
          data && {
            ...data,
            savedIn: {
              ...data.savedIn,
              trips: data.savedIn.trips.map((row) =>
                row.id === tripId ? { ...row, inBucket: adding } : row,
              ),
            },
          },
      );
      void client.invalidateQueries({ queryKey: placeKeys.bucket(tripId) });
      void client.invalidateQueries({ queryKey: ['me', 'trips', 'planning'] });
      return null;
    } catch (error) {
      if (!active()) return null;
      client.setQueryData(placeKeys.state(place.id), previous);
      patch(previous.saved);
      if (countPatched) adjustCount(adding ? -1 : 1);
      // A 409 is only bucket_full (MAX_BUCKET_PLACES): adding a place that's
      // already there returns it with 200. Say so, instead of "try again".
      if (adding && error instanceof ApiError && error.status === 409) return BUCKET_FULL_MESSAGE;
      return "Couldn't update this trip. Try again.";
    }
  };
}

// Logic for a trip's Bucket (#140 BUCKET-2) and the Planning list in Saved,
// kept free of React Native so the node tests can import it.
import type { InfiniteData, QueryClient } from '@tanstack/react-query';
import type { BucketItemResponse, PaginatedResponse, PlanningTripResponse } from 'shared-types';

import { MAX_BUCKET_NOTE_LENGTH, MAX_BUCKET_PLACES } from '@/api/bucket';
import { canRemoveBucket, invalidatePlaceFlags, placeKeys, type SaveState } from '@/lib/places/save-state';
import { formatShortDateRange } from '@/utils/local-date';

export type BucketPages = InfiniteData<PaginatedResponse<BucketItemResponse>>;

/** Only the person who added a place can edit its note (DOC-3). */
export function canEditNote(item: Pick<BucketItemResponse, 'addedBy'>, meId: string): boolean {
  return item.addedBy.id === meId;
}

/** Places you added, or any place if you own the trip (DOC-3). */
export function canRemove(item: BucketItemResponse, meId: string, isOwner: boolean): boolean {
  return canRemoveBucket(item, meId, isOwner);
}

/**
 * How many places the bucket holds. The bucket's pages don't carry a total,
 * so this is the trip's `bucketCount` from the Planning list when it's loaded,
 * and never fewer than the rows loaded so far.
 */
export function bucketTotal(
  planning: InfiniteData<PaginatedResponse<Pick<PlanningTripResponse, 'id' | 'bucketCount'>>> | undefined,
  tripId: string,
  loaded: number,
): number {
  const trip = planning?.pages.flatMap((page) => page.items).find((item) => item.id === tripId);
  return Math.max(trip?.bucketCount ?? 0, loaded);
}

/** SHARE-09d: a full bucket says so up front instead of failing the next add. */
export function isBucketFull(count: number): boolean {
  return count >= MAX_BUCKET_PLACES;
}

export const BUCKET_FULL_MESSAGE = `This bucket is full. It holds up to ${MAX_BUCKET_PLACES} places, so remove one to add another.`;

/** Characters as the API counts them (code points), for the note's "78 / 280" */
export function noteLength(note: string): number {
  return [...note.trim()].length;
}

export function noteTooLong(note: string): boolean {
  return noteLength(note) > MAX_BUCKET_NOTE_LENGTH;
}

/** What PATCH gets: the trimmed note, or null to clear it */
export function noteToSend(note: string): string | null {
  return note.trim() || null;
}

// Optimistic cache changes on the bucket's pages. Each returns the same object
// when nothing changes, and undefined stays undefined (nothing loaded yet).

export function withoutItem(data: BucketPages | undefined, id: string): BucketPages | undefined {
  if (!data) return data;
  return { ...data, pages: data.pages.map((page) => ({ ...page, items: page.items.filter((item) => item.id !== id) })) };
}

export function withNote(data: BucketPages | undefined, id: string, note: string | null): BucketPages | undefined {
  if (!data) return data;
  return {
    ...data,
    pages: data.pages.map((page) => ({
      ...page,
      items: page.items.map((item) => (item.id === id ? { ...item, note } : item)),
    })),
  };
}

/**
 * Puts one item back after a failed removal, where it was in `previous`,
 * without undoing anything else that changed meanwhile (another removal that
 * went through, a place added from the Save sheet). If its page is gone (a
 * refetch since), it's left for the next refetch to bring back.
 */
export function withRestoredItem(
  current: BucketPages | undefined,
  previous: BucketPages | undefined,
  item: BucketItemResponse,
): BucketPages | undefined {
  if (!current || !previous) return current;
  const pageIndex = previous.pages.findIndex((page) => page.items.some((row) => row.id === item.id));
  const page = current.pages[pageIndex];
  if (pageIndex === -1 || !page || page.items.some((row) => row.id === item.id)) return current;
  // Back after the nearest row before it that's still there (one may have
  // been removed meanwhile), or first on its page
  const before = previous.pages[pageIndex].items;
  let at = 0;
  for (let i = before.findIndex((row) => row.id === item.id) - 1; i >= 0; i--) {
    const index = page.items.findIndex((row) => row.id === before[i].id);
    if (index !== -1) {
      at = index + 1;
      break;
    }
  }
  const items = [...page.items];
  items.splice(at, 0, item);
  return { ...current, pages: current.pages.map((p, i) => (i === pageIndex ? { ...p, items } : p)) };
}

/**
 * After a place leaves this trip's bucket, its + (PLACE-2) should clear if it
 * isn't saved anywhere else now. Once you've used the Save sheet on it, the
 * place keeps its own state: take this trip out of it, unless the sheet is
 * changing it. Otherwise only the server knows whether it's still saved (to
 * you, or in another bucket), so the lists carrying its flag refetch.
 */
export function leftBucket(client: QueryClient, locationId: string, tripId: string): void {
  const key = placeKeys.state(locationId);
  if (!client.getQueryData<SaveState>(key)) {
    invalidatePlaceFlags(client);
    return;
  }
  client.setQueryData<SaveState>(key, (state) => {
    if (!state || state.pending || !state.buckets.includes(tripId)) return state;
    const buckets = state.buckets.filter((id) => id !== tripId);
    return { ...state, buckets, saved: state.personal || buckets.length > 0 };
  });
}

/** "No places yet", "1 place", "4 places" */
export function placesLabel(count: number): string {
  if (count === 0) return 'No places yet';
  return count === 1 ? '1 place' : `${count} places`;
}

/**
 * A Planning row's line under the title (SHARE-10): "Oct 12 – 18 · 4 places",
 * and on a trip you joined, whose it is first: "Maya's trip · Apr 3 – 9 · 4 places".
 */
export function planningSubtitle(
  trip: Pick<PlanningTripResponse, 'owner' | 'startDate' | 'endDate' | 'bucketCount'>,
  meId: string,
): string {
  const parts = [formatShortDateRange(trip.startDate, trip.endDate), placesLabel(trip.bucketCount)];
  if (trip.owner.id !== meId) {
    const name = trip.owner.firstName.trim() || trip.owner.username || 'Someone';
    parts.unshift(`${name}'s trip`);
  }
  return parts.join(' · ');
}

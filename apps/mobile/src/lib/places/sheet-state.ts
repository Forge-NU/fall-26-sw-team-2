import type {
  PaginatedResponse,
  PlaceSavedInResponse,
  PlanningTripResponse,
} from 'shared-types';
import { BUCKET_LIVE, getPlaceSavedIn } from '@/api/bucket';
import { getLocationDetail } from '@/api/map';
import { listPlanningTrips } from '@/api/collaboration';
import { getMockMode } from '@/api/mock';
import { listSavedPlaces } from '@/api/places';

export const canUseBuckets = () => BUCKET_LIVE || getMockMode() !== 'auto';
export async function allPages<T>(
  fetch: (
    cursor: string | null,
    signal?: AbortSignal,
  ) => Promise<PaginatedResponse<T>>,
  signal?: AbortSignal,
): Promise<T[]> {
  const items: T[] = [];
  const seen = new Set<string>();
  let cursor: string | null = null;
  do {
    signal?.throwIfAborted();
    const page = await fetch(cursor, signal);
    signal?.throwIfAborted();
    items.push(...page.items);
    cursor = page.nextCursor;
    if (cursor && seen.has(cursor)) throw new Error('Repeated page cursor');
    if (cursor) seen.add(cursor);
  } while (cursor);
  return items;
}
export type SaveSheetState = {
  savedIn: PlaceSavedInResponse;
  trips: PlanningTripResponse[];
  bucketsAvailable: boolean;
  savedAnywhere?: boolean;
};
export async function loadSaveSheet(
  id: string,
  signal?: AbortSignal,
): Promise<SaveSheetState> {
  const bucketsAvailable = canUseBuckets();
  const [trips, state, savedAnywhere] = await Promise.all([
    allPages(listPlanningTrips, signal),
    bucketsAvailable
      ? getPlaceSavedIn(id, signal)
      : allPages(listSavedPlaces, signal).then((items) => ({
          savedByMe: items.some((item) => item.location.id === id),
          trips: [],
        })),
    bucketsAvailable
      ? undefined
      : getLocationDetail(id, { audience: 'everyone', category: null })
          .then((place) => place.savedByMe)
          .catch(() => undefined),
  ]);
  signal?.throwIfAborted();
  return { trips, savedIn: state, bucketsAvailable, savedAnywhere };
}

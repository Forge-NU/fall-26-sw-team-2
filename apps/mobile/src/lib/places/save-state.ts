import type { InfiniteData, QueryClient } from '@tanstack/react-query';
import type {
  BucketItemResponse,
  LocationResponse,
  PaginatedResponse,
  SavedPlaceResponse,
} from 'shared-types';

export const placeKeys = {
  saved: ['me', 'saved', 'places'] as const,
  state: (id: string) => ['place-saves', id] as const,
  sheet: (id: string) => ['place-saved-in', id] as const,
  bucket: (id: string) => ['trip-bucket', id] as const,
};
export type SaveState = {
  personal: boolean;
  buckets: string[];
  saved: boolean;
  pending: boolean;
  requestId?: number;
};
type SavedPages = InfiniteData<PaginatedResponse<SavedPlaceResponse>>;

// Only rewrite location objects: post and trip bookmarks also use savedByMe.
export function withPlaceSaved(
  data: unknown,
  id: string,
  saved: boolean,
): unknown {
  if (!data || typeof data !== 'object') return data;
  if (Array.isArray(data)) {
    const next = data.map((item) => withPlaceSaved(item, id, saved));
    return next.some((item, i) => item !== data[i]) ? next : data;
  }
  const row = data as Record<string, unknown>;
  if (row.id === id && row.provider !== 'custom')
    return { ...row, savedByMe: saved };
  let changed = false;
  const next = Object.fromEntries(
    Object.entries(row).map(([key, value]) => {
      const updated = withPlaceSaved(value, id, saved);
      changed ||= updated !== value;
      return [key, updated];
    }),
  );
  return changed ? next : data;
}

export function withPersonalSave(
  data: SavedPages | undefined,
  place: LocationResponse,
  saved: boolean,
  savedAt: string,
): SavedPages | undefined {
  if (!data) return data;
  const pages = data.pages.map((page) => ({
    ...page,
    items: page.items.filter((item) => item.location.id !== place.id),
  }));
  if (saved && pages.length) {
    const restored = { location: { ...place, savedByMe: true }, savedAt };
    let inserted = false;
    for (const page of pages) {
      const index = page.items.findIndex(
        (item) =>
          savedAt > item.savedAt ||
          (savedAt === item.savedAt && place.id > item.location.id),
      );
      if (index >= 0) {
        page.items.splice(index, 0, restored);
        inserted = true;
        break;
      }
    }
    if (!inserted) pages[pages.length - 1].items.push(restored);
  }

  return { ...data, pages };
}

/**
 * Refetches the lists whose places carry `savedByMe`, so each + shows what
 * the server says. For when a change can't be patched in, such as a place
 * leaving a bucket while it may still be saved somewhere else.
 */
export function invalidatePlaceFlags(client: QueryClient): void {
  void client.invalidateQueries({ queryKey: placeKeys.saved });
  void client.invalidateQueries({
    predicate: (query) =>
      ['map', 'locations', 'search', 'trips', 'posts'].includes(
        String(query.queryKey[0]),
      ),
  });
}

export function canRemoveBucket(
  item: BucketItemResponse,
  viewerId: string,
  owner: boolean,
): boolean {
  return owner || item.addedBy.id === viewerId;
}

export function createPlaceSaveActions(
  client: QueryClient,
  api: {
    save: (id: string) => Promise<unknown>;
    unsave: (id: string) => Promise<unknown>;
    readFlag?: (id: string) => Promise<boolean>;
  },
  events: {
    failure: () => void;
    removed: (name: string, undo: () => void) => void;
  },
) {
  const pending = new Set<string>();
  let sequence = 0;
  function patch(id: string, saved: boolean) {
    for (const query of client.getQueryCache().findAll()) {
      const next = withPlaceSaved(query.state.data, id, saved);
      if (next !== query.state.data) client.setQueryData(query.queryKey, next);
    }
  }
  return {
    async personal(
      place: LocationResponse,
      saved: boolean,
      offerUndo = false,
    ): Promise<boolean> {
      if (
        place.provider === 'custom' ||
        pending.has(place.id) ||
        client.getQueryData<SaveState>(placeKeys.state(place.id))?.pending
      )
        return false;
      pending.add(place.id);
      const requestId = ++sequence;
      const active = () =>
        client.getQueryData<SaveState>(placeKeys.state(place.id))?.requestId ===
        requestId;
      const previous = client.getQueryData<SaveState>(
        placeKeys.state(place.id),
      );
      const oldItem = client
        .getQueryData<SavedPages>(placeKeys.saved)
        ?.pages.flatMap((p) => p.items)
        .find((i) => i.location.id === place.id);
      const oldSaved = previous?.saved ?? place.savedByMe ?? Boolean(oldItem);
      const state: SaveState = previous ?? {
        personal: Boolean(oldItem),
        buckets: [],
        saved: oldSaved,
        pending: false,
      };
      const beforeFlags = new Map(
        client
          .getQueryCache()
          .findAll()
          .map((q) => [q.queryHash, q.state.data]),
      );
      const nextSaved = saved || state.buckets.length > 0;
      client.setQueryData(placeKeys.state(place.id), {
        ...state,
        personal: saved,
        saved: nextSaved,
        pending: true,
        requestId,
      });
      const stateQuery = client
        .getQueryCache()
        .find({ queryKey: placeKeys.state(place.id), exact: true });
      const sameAccount = () =>
        client
          .getQueryCache()
          .find({ queryKey: placeKeys.state(place.id), exact: true }) ===
        stateQuery;
      await client.cancelQueries({
        predicate: (query) =>
          query.queryKey[0] !== 'place-saves' &&
          (withPlaceSaved(query.state.data, place.id, !oldSaved) !==
            query.state.data ||
            query.queryKey[0] === 'place-saved-in' ||
            (query.queryKey[0] === 'me' &&
              query.queryKey[1] === 'saved' &&
              query.queryKey[2] === 'places')),
      });
      if (!active()) {
        pending.delete(place.id);
        return false;
      }
      patch(place.id, nextSaved);
      client.setQueryData<SavedPages>(placeKeys.saved, (data) =>
        withPersonalSave(data, place, saved, new Date().toISOString()),
      );
      try {
        await (saved ? api.save(place.id) : api.unsave(place.id));
        if (!active()) return false;
        let confirmed = nextSaved;
        // One refresh after a mutation (not a request for every + on screen).
        // Needed when personal saves are live but saved-in is not yet live.
        if (api.readFlag) {
          try {
            confirmed = await api.readFlag(place.id);
          } catch {
            /* Existing results refetch below. */
          }
        }
        if (!active()) return false;
        patch(place.id, confirmed);
        client.setQueryData<SaveState>(
          placeKeys.state(place.id),
          (current) =>
            current && { ...current, saved: confirmed, pending: false },
        );
        if (!saved && offerUndo)
          events.removed(place.name, () => {
            if (sameAccount()) void this.personal(place, true);
          });
        return true;
      } catch {
        if (!active()) return false;
        client.setQueryData(placeKeys.state(place.id), {
          ...state,
          pending: false,
          requestId,
        });
        // Restore only this place, never another save that completed meanwhile.
        for (const query of client.getQueryCache().findAll()) {
          const original = beforeFlags.get(query.queryHash);
          const findFlag = (data: unknown): boolean | undefined => {
            if (!data || typeof data !== 'object') return undefined;
            const row = data as Record<string, unknown>;
            if (row.id === place.id && row.provider !== 'custom')
              return row.savedByMe as boolean | undefined;
            for (const value of Object.values(row)) {
              const result = findFlag(value);
              if (result !== undefined) return result;
            }
            return undefined;
          };
          const flag = findFlag(original);
          if (flag !== undefined)
            client.setQueryData(
              query.queryKey,
              withPlaceSaved(query.state.data, place.id, flag),
            );
        }
        client.setQueryData<SavedPages>(placeKeys.saved, (data) =>
          withPersonalSave(
            data,
            oldItem?.location ?? place,
            Boolean(oldItem),
            oldItem?.savedAt ?? '',
          ),
        );
        events.failure();
        return false;
      } finally {
        pending.delete(place.id);
        if (active()) {
          void client.invalidateQueries({
            queryKey: placeKeys.sheet(place.id),
          });
          invalidatePlaceFlags(client);
        }
      }
    },
  };
}

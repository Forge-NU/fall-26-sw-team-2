// What of the query cache is saved on the phone (DATA-1), as pure rules so
// node --test can check them. lib/query-persist.ts does the saving.

/** Saved data older than this isn't shown; the app loads fresh instead. */
export const CACHE_MAX_AGE = 24 * 60 * 60 * 1000;

/**
 * Bump when a cached response changes shape in a way old data would break,
 * so phones drop their saved cache instead of showing it. The app version is
 * part of the key too.
 */
export const CACHE_SCHEMA = 2;

/** How many trip pages (a trip and its posts) are kept, newest first. */
export const MAX_SAVED_TRIPS = 20;

/** The phone storage key for one account's saved cache, so accounts never share it. */
export function cacheStorageKey(userId: string): string {
  return `yuji.query-cache.v${CACHE_SCHEMA}.${userId}`;
}

/** Busts the saved cache when the app version or CACHE_SCHEMA changes. */
export function cacheBuster(appVersion: string | undefined): string {
  return `${CACHE_SCHEMA}:${appVersion ?? 'dev'}`;
}

/**
 * Whether a query is worth saving: the screens people open first and come
 * back to. Searches, the map and lookups change with every use, so they load
 * fresh. `meId` limits profile data to your own.
 */
export function shouldSaveQueryKey(key: readonly unknown[], meId: string): boolean {
  const [a, b, c] = key;
  if (a === 'feed') return true;
  if (a === 'me') {
    // Your profile, planning and active trips, notifications and saved lists
    return b === 'profile' || b === 'trips' || b === 'notifications' || b === 'saved';
  }
  if (a === 'users') return b === meId && (c === 'profile' || c === 'trips' || c === 'posts');
  // A trip you opened, and its posts: not its stories, invites or members
  if (a === 'trips') return typeof b === 'string' && (key.length === 2 || c === 'posts');
  return false;
}

/**
 * A copy of `data` with Google's place content taken out (LOC-8 #263):
 * Google's terms don't allow keeping its names or addresses, so a saved
 * Google place keeps only its ID, coordinates and our own fields. On launch
 * it shows "Place" until the refetch fills the name back in.
 */
export function withoutGoogleContent<T>(data: T): T {
  const strip = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(strip);
    if (typeof value !== 'object' || value === null) return value;
    const object = value as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const [key, child] of Object.entries(object)) out[key] = strip(child);
    if (object.provider === 'google' && typeof object.providerPlaceId === 'string' && 'name' in object) {
      Object.assign(out, { name: 'Place', address: null, city: null, region: null, countryCode: null, area: null });
    }
    return out;
  };
  return strip(data) as T;
}

type InfiniteData = { pages: unknown[]; pageParams: unknown[] };

function isInfiniteData(data: unknown): data is InfiniteData {
  return (
    typeof data === 'object' &&
    data !== null &&
    Array.isArray((data as InfiniteData).pages) &&
    Array.isArray((data as InfiniteData).pageParams)
  );
}

type SavedQuery = {
  queryKey: readonly unknown[];
  state: { data?: unknown; dataUpdatedAt: number };
};

/**
 * Shrinks what's saved: a paged list keeps its first page only (it refetches
 * just that page on launch, then loads more as you scroll), and only the
 * MAX_SAVED_TRIPS most recently loaded trip pages are kept. Google's place
 * names and addresses are never saved (withoutGoogleContent).
 */
export function trimForStorage<Q extends SavedQuery>(queries: readonly Q[]): Q[] {
  const tripIds = [
    ...new Set(
      [...queries]
        .filter((query) => query.queryKey[0] === 'trips')
        .sort((x, y) => y.state.dataUpdatedAt - x.state.dataUpdatedAt)
        .map((query) => query.queryKey[1]),
    ),
  ].slice(0, MAX_SAVED_TRIPS);
  const keptTrips = new Set(tripIds);

  return queries
    .filter((query) => query.queryKey[0] !== 'trips' || keptTrips.has(query.queryKey[1]))
    .map((query) => {
      const data = query.state.data;
      const trimmed =
        isInfiniteData(data) && data.pages.length > 1
          ? { pages: data.pages.slice(0, 1), pageParams: data.pageParams.slice(0, 1) }
          : data;
      return { ...query, state: { ...query.state, data: withoutGoogleContent(trimmed) } };
    });
}

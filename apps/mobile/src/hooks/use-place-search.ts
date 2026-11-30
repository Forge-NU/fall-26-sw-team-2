import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { searchPlaces } from '@/api/locations';

export const MIN_PLACE_QUERY = 2;
const DEBOUNCE_MS = 250;

// Place search for the location picker and New trip. Waits for typing to
// pause and for at least 2 characters (DOC-1) before calling Mapbox. `types`
// limits the kinds of place (see searchPlaces), and `poiCategory` to one Mapbox
// category (the map search's category chips).
export function usePlaceSearch(query: string, sessionToken: string, types?: readonly string[], poiCategory?: string) {
  const [debounced, setDebounced] = useState(query.trim());

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(query.trim()), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [query]);

  const enabled = debounced.length >= MIN_PLACE_QUERY;
  const kinds = types?.join(',') ?? 'all';
  const category = poiCategory ?? 'any';
  const result = useQuery({
    queryKey: ['places', 'search', debounced, sessionToken, kinds, category],
    queryFn: () => searchPlaces(debounced, sessionToken, types, poiCategory),
    enabled,
    staleTime: 5 * 60_000,
    // Keep the last list while the next query loads, but only for the same kind
    // of place: a new category chip mustn't show the old category's places
    placeholderData: (previous, previousQuery) =>
      previousQuery?.queryKey[4] === kinds && previousQuery.queryKey[5] === category ? previous : undefined,
  });

  return {
    suggestions: enabled ? (result.data ?? []) : [],
    searching: enabled && (result.isFetching || debounced !== query.trim()),
    error: enabled ? result.error : null,
  };
}

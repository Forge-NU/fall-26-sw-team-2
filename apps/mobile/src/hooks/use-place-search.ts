import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { areaKey, searchPlaces, type PlaceSearchOptions } from '@/api/locations';

export const MIN_PLACE_QUERY = 2;
const DEBOUNCE_MS = 250;

// Place search for the location picker, New trip and the map. Waits for
// typing to pause and for at least 2 characters (DOC-1) before asking the
// API (GET /api/places/autocomplete, LOC-4 #217). `options` says what kind of
// place, which category and where to look.
export function usePlaceSearch(query: string, options: PlaceSearchOptions = {}) {
  const [debounced, setDebounced] = useState(query.trim());

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(query.trim()), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [query]);

  const enabled = debounced.length >= MIN_PLACE_QUERY;
  const kind = `${options.scope ?? 'poi'}:${options.category ?? 'any'}`;
  const area = areaKey(options.area);
  const result = useQuery({
    queryKey: ['places', 'search', debounced, kind, area],
    queryFn: () => searchPlaces(debounced, options),
    enabled,
    staleTime: 5 * 60_000,
    // Keep the last list while the next query loads, but only for the same kind
    // of place: a new category chip mustn't show the old category's places
    placeholderData: (previous, previousQuery) => (previousQuery?.queryKey[3] === kind ? previous : undefined),
  });

  return {
    suggestions: enabled ? (result.data ?? []) : [],
    searching: enabled && (result.isFetching || debounced !== query.trim()),
    error: enabled ? result.error : null,
  };
}

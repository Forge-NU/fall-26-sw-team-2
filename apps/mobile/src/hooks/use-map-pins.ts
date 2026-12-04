import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { MapBounds, MapPinsResponse } from 'shared-types';

import { searchPlacesInCategory, type ProviderPlace } from '@/api/locations';
import { getMapPins, mapScope, type MapFilters } from '@/api/map';
import { queryKeys } from '@/api/query-keys';
import { pinsExtent, regionToBounds, roundBounds, WORLD_BOUNDS, type MapRegion } from '@/lib/map/live-map';
import { showToast } from '@/lib/toast';

// The map waits this long after it settles before asking, so a pan that
// stops and starts again sends one request
const SETTLE_MS = 350;

const EMPTY: MapPinsResponse = { pins: [], clustered: false, totals: { locationCount: 0, postCount: 0 } };

/**
 * The pins for the map's region and filters (MAP-3 #47). One request per
 * settled viewport, keyed on the rounded bounds, and the last pins stay up
 * while the next ones load or if they fail. With a category on, also the
 * places of that category from search that aren't on Yuji yet.
 */
export function useMapPins(region: MapRegion | null, filters: MapFilters) {
  const [bounds, setBounds] = useState<MapBounds | null>(null);

  useEffect(() => {
    if (!region) return;
    const timer = setTimeout(() => {
      const next = roundBounds(regionToBounds(region));
      // Same rounded box: keep the old object so the query key doesn't change
      setBounds((current) => (current && sameBounds(current, next) ? current : next));
    }, SETTLE_MS);
    return () => clearTimeout(timer);
  }, [region]);

  const pins = useQuery({
    queryKey: queryKeys.mapPins(bounds, mapScope(filters), filters.category),
    queryFn: ({ signal }) => getMapPins(bounds!, filters, signal),
    enabled: bounds !== null,
    placeholderData: keepPreviousData,
    // The screen shows its own toast with Try again
    meta: { toast: false },
  });

  const category = filters.category;
  const provider = useQuery({
    queryKey: queryKeys.providerCategory(bounds, category),
    queryFn: ({ signal }) => searchPlacesInCategory(category!, bounds!, signal),
    enabled: bounds !== null && category !== null,
    staleTime: 10 * 60_000,
    placeholderData: (previous, previousQuery) =>
      // Only keep the last places while panning in the same category
      previousQuery?.queryKey[3] === category ? previous : undefined,
    meta: { toast: false },
    retry: false,
  });

  // Toast once per failure, keeping whatever pins are already up
  const failedAt = useRef(0);
  const { errorUpdatedAt, isError, refetch } = pins;
  useEffect(() => {
    if (!isError || errorUpdatedAt === failedAt.current) return;
    failedAt.current = errorUpdatedAt;
    showToast({
      message: 'Couldn’t load the map',
      variant: 'error',
      action: { label: 'Try again', onPress: () => void refetch() },
    });
  }, [isError, errorUpdatedAt, refetch]);

  const data = pins.data ?? EMPTY;

  // Places already on Yuji show as Yuji pins instead
  const newPlaces = useMemo<ProviderPlace[]>(() => {
    if (!category || !provider.data) return [];
    const onYuji = new Set(
      data.pins.flatMap((pin) => (pin.kind === 'place' && pin.location.provider !== 'custom' ? [pin.location.providerPlaceId] : [])),
    );
    return provider.data.filter((place) => !onYuji.has(place.placeId));
  }, [category, provider.data, data.pins]);

  return {
    ...data,
    newPlaces,
    loading: pins.isFetching,
    refetch: pins.refetch,
  };
}

/**
 * All of one traveler's places (MAP-4 #95), for zooming to fit them and for
 * the empty card. One request for the whole world: past 300 places it comes
 * back as clusters, whose bounds still give the extent. Not filtered by
 * category, so "no places" means none at all.
 */
export function useTravelerPins(userId: string | null) {
  const query = useQuery({
    queryKey: queryKeys.mapPins(WORLD_BOUNDS, `user:${userId}`, null),
    queryFn: ({ signal }) => getMapPins(WORLD_BOUNDS, { audience: 'everyone', category: null, userId }, signal),
    enabled: userId !== null,
    // No screen error state shows this failure (the map just doesn't zoom), so toast even on a first load
    meta: { toast: true },
  });
  const extent = useMemo(() => (query.data ? pinsExtent(query.data.pins) : null), [query.data]);
  return {
    /** Null until it loads (or with no traveler) */
    extent,
    empty: query.data ? query.data.totals.locationCount === 0 : false,
    loaded: query.data !== undefined,
    failed: query.isError,
    refetch: query.refetch,
  };
}

function sameBounds(a: MapBounds, b: MapBounds): boolean {
  return a.north === b.north && a.south === b.south && a.east === b.east && a.west === b.west;
}

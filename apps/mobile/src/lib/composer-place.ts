// Opening the post composer with a place already picked, from the map's Log a
// visit (MAP-3 #47). Kept out of the screens so node --test can import it.
import type { LocationResponse, ResolveLocationRequest } from 'shared-types';

import type { PickedLocation } from '@/lib/picked-location';

type MapboxPlace = Extract<ResolveLocationRequest, { kind: 'mapbox' }>;

/**
 * A place on Yuji (already a locations row) or a Mapbox place nobody has
 * posted at. The new place isn't stored until the post is created, so backing
 * out of the composer leaves nothing behind.
 */
export type ComposerPlace = { kind: 'picked'; location: PickedLocation } | { kind: 'new'; place: MapboxPlace };

/** For the composer's `place` route param */
export function encodeComposerPlace(place: ComposerPlace): string {
  return JSON.stringify(place);
}

/** The `place` route param, or null if it's missing or not one of ours */
export function decodeComposerPlace(param: string | string[] | undefined): ComposerPlace | null {
  if (typeof param !== 'string' || !param) return null;
  try {
    const value = JSON.parse(param) as ComposerPlace;
    if (value?.kind === 'picked' && value.location?.kind && value.location.kind !== 'custom') return value;
    if (value?.kind === 'new' && value.place?.kind === 'mapbox' && typeof value.place.mapboxId === 'string') return value;
  } catch {
    // Not JSON: open the composer without a place
  }
  return null;
}

/**
 * How the composer's location field shows a new place before it's stored. It
 * has no id yet, so it's only for display; submit resolves it first.
 */
export function previewLocation(place: MapboxPlace): PickedLocation {
  const location: LocationResponse = {
    id: '',
    provider: 'mapbox',
    providerPlaceId: place.mapboxId,
    name: place.name,
    address: place.address ?? null,
    latitude: place.latitude,
    longitude: place.longitude,
    city: place.city ?? null,
    region: place.region ?? null,
    countryCode: place.countryCode ?? null,
    category: place.category ?? null,
    rating: null,
  };
  return { kind: 'mapbox', location };
}

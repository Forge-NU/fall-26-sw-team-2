// Opening the post composer with a place already picked, from the map's Log a
// visit (MAP-3 #47). Kept out of the screens so node --test can import it.
import type { LocationResponse, ProviderPlace } from 'shared-types';

import type { PickedLocation } from '@/lib/picked-location';

/**
 * A place on Yuji (already a locations row) or a place from search nobody has
 * posted at. The new place isn't stored until the post is created, so backing
 * out of the composer leaves nothing behind.
 */
export type ComposerPlace = { kind: 'picked'; location: PickedLocation } | { kind: 'new'; place: ProviderPlace };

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
    if (value?.kind === 'new' && value.place?.kind === 'place' && typeof value.place.placeId === 'string') return value;
  } catch {
    // Not JSON: open the composer without a place
  }
  return null;
}

/**
 * How the composer's location field shows a new place before it's stored. It
 * has no id yet, so it's only for display; submit resolves it first.
 */
export function previewLocation(place: ProviderPlace): PickedLocation {
  const location: LocationResponse = {
    id: '',
    provider: 'geoapify',
    providerPlaceId: place.placeId,
    name: place.name,
    address: place.address ?? null,
    latitude: place.latitude,
    longitude: place.longitude,
    city: place.city ?? null,
    region: place.region ?? null,
    countryCode: place.countryCode ?? null,
    area: place.area ?? null,
    category: place.category ?? null,
    rating: null,
  };
  return { kind: 'place', location };
}

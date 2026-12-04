import type { LocationResponse } from 'shared-types';

/**
 * Where in the city a place is, for a Bucket row (SHARE-08): its area from
 * #136 BUCKET-1, like "Cais do Sodré", else the city, else the region. Never
 * the street address.
 */
export function placeArea(location: Pick<LocationResponse, 'area' | 'city' | 'region'>): string {
  return location.area?.trim() || location.city?.trim() || location.region?.trim() || '';
}

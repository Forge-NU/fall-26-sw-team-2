import type { LocationCategory } from 'shared-types';

// MAP-2 (#46). The app maps the Mapbox POI category to one of these when a
// place is first created on Yuji; the person can change it before posting.
export const LOCATION_CATEGORIES = [
  'food',
  'hotels',
  'sightseeing',
  'activities',
] as const satisfies readonly LocationCategory[];

import type { LocationCategory, SearchRequest, SearchSort, SearchType } from 'shared-types';

import { tripRangeText } from '@/lib/trip-form';

// Map tab search's filters and the controls each scope shows (REB-9 #166,
// frames MAP-05a to 05i, 06a and 06b). No React, so node --test can import it.

export type SearchTab = 'all' | SearchType;
export type MinRating = 4 | 4.5;

export type SearchFilters = {
  /** YYYY-MM-DD, both set or both null (the calendar picks a range) */
  from: string | null;
  to: string | null;
  minRating: MinRating | null;
  sort: SearchSort;
  /** The category chips: Yuji places by their stored category, places from search by their mapped category */
  category: LocationCategory | null;
};

export const SEARCH_TABS = ['all', 'people', 'places', 'trips', 'posts'] as const;

export const TAB_LABELS: Record<SearchTab, string> = {
  all: 'All',
  people: 'People',
  places: 'Places',
  trips: 'Trips',
  posts: 'Posts',
};

export const SORT_OPTIONS: { value: SearchSort; label: string }[] = [
  { value: 'relevance', label: 'Most relevant' },
  { value: 'newest', label: 'Newest' },
];

/** The Rating menu (06b). MenuPopover takes strings, so "any" stands for no minimum. */
export type RatingChoice = 'any' | '4' | '4.5';
export const RATING_OPTIONS: { value: RatingChoice; label: string }[] = [
  { value: 'any', label: 'Any rating' },
  { value: '4', label: '4+ stars' },
  { value: '4.5', label: '4.5+ stars' },
];

export const ratingChoice = (minRating: MinRating | null): RatingChoice =>
  minRating === null ? 'any' : (String(minRating) as RatingChoice);

export const minRatingOf = (choice: RatingChoice): MinRating | null =>
  choice === 'any' ? null : (Number(choice) as MinRating);

export function defaultSearchFilters(): SearchFilters {
  return { from: null, to: null, minRating: null, sort: 'relevance', category: null };
}

/** Which filters a scope sends. The API applies dates to trips and posts, rating to places and posts. */
export function applicableFilters(tab: SearchTab) {
  return {
    dates: tab === 'all' || tab === 'trips' || tab === 'posts',
    rating: tab === 'all' || tab === 'places' || tab === 'posts',
    category: tab === 'all' || tab === 'places',
  };
}

/**
 * The controls each scope shows. All and Posts: Sort and the Filters button.
 * Places: Sort and a Rating menu. Trips: Sort and a Dates button. People: only
 * the count. The category chips sit under the scopes on All and Places.
 */
export function searchControls(tab: SearchTab) {
  return {
    sort: tab !== 'people',
    filtersButton: tab === 'all' || tab === 'posts',
    ratingMenu: tab === 'places',
    datesButton: tab === 'trips',
    categories: tab === 'all' || tab === 'places',
  };
}

/** The Filters button's badge: the dates and rating set for this scope (the sheet's two rows) */
export function activeFilterCount(filters: SearchFilters, tab: SearchTab): number {
  const applies = applicableFilters(tab);
  return Number(applies.dates && filters.from !== null) + Number(applies.rating && filters.minRating !== null);
}

/** Whether "Clear filters" has anything to clear: the sheet's filters, or a category chip */
export function hasActiveFilters(filters: SearchFilters, tab: SearchTab): boolean {
  return activeFilterCount(filters, tab) > 0 || (applicableFilters(tab).category && filters.category !== null);
}

/** Clears what narrows the results; the sort stays */
export function clearFilters(filters: SearchFilters): SearchFilters {
  return { ...defaultSearchFilters(), sort: filters.sort };
}

/** "Dec 4 – 6", or null with no dates */
export function datesLabel(filters: Pick<SearchFilters, 'from' | 'to'>): string | null {
  return filters.from && filters.to ? tripRangeText(filters.from, filters.to) : null;
}

function isDate(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value)
    && Number.isFinite(Date.parse(value))
    && new Date(value).toISOString().slice(0, 10) === value;
}

export function filterError(filters: SearchFilters, tab: SearchTab): string | null {
  if (!applicableFilters(tab).dates) return null;
  if ((filters.from && !isDate(filters.from)) || (filters.to && !isDate(filters.to))) return 'Choose valid dates.';
  if (filters.from && filters.to && filters.from > filters.to) return 'End date must be on or after start date.';
  return null;
}

export function buildSearchRequest(q: string, tab: SearchTab, filters: SearchFilters): SearchRequest {
  const error = filterError(filters, tab);
  if (error) throw new Error(error);
  const applies = applicableFilters(tab);
  const request: SearchRequest = { q: q.trim().replace(/\s+/g, ' '), sort: filters.sort };
  if (tab !== 'all') request.type = tab;
  if (applies.dates && filters.from) request.from = filters.from;
  if (applies.dates && filters.to) request.to = filters.to;
  if (applies.rating && filters.minRating !== null) request.minRating = filters.minRating;
  if (applies.category && filters.category !== null) request.category = filters.category;
  return request;
}

export function hasSearchWords(q: string) {
  return [...q.trim()].length >= 2;
}

const COUNT_NOUN: Record<SearchTab, [one: string, many: string]> = {
  all: ['result', 'results'],
  people: ['person', 'people'],
  places: ['place', 'places'],
  trips: ['trip', 'trips'],
  posts: ['post', 'posts'],
};

/**
 * The count over the results: "7 places", "1 person". Search has no totals, so
 * it counts what's loaded, with a + when there's more: "20+ places".
 */
export function resultCountLabel(tab: SearchTab, count: number, more: boolean): string {
  const [one, many] = COUNT_NOUN[tab];
  return `${count}${more ? '+' : ''} ${count === 1 && !more ? one : many}`;
}

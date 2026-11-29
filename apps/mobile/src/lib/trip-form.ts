// Trip field rules from DOC-1 (#33), checked before saving so the form can
// highlight fields instead of waiting on a 400. Trips have no description
// since #163 REB-6; the place picked in New trip is `locationId`.
import type { CreateTripRequest, PlaceSuggestion, UpdateTripRequest } from 'shared-types';

import { isDateWithin, monthName, tripDayCount } from '@/utils/local-date';

export type TripFormValues = {
  title: string;
  /** Display text for where the trip is, e.g. "Lisbon, Portugal" */
  destination: string;
  /** The picked place (POST /api/locations/resolve); null on older trips */
  locationId: string | null;
  startDate: string | null;
  endDate: string | null;
};

export type TripFormErrors = Partial<Record<keyof TripFormValues, string>>;

export const TRIP_LIMITS = { title: 100, destination: 100 } as const;

// What New trip's place search shows: cities, regions and countries (#163),
// as Mapbox Search Box feature types
export const TRIP_PLACE_TYPES = ['country', 'region', 'district', 'place'] as const;

// Counts code points, the way Postgres does, so ❤️ is 2
export function charCount(text: string): number {
  return [...text].length;
}

// Cuts to `max` code points, so a long Mapbox name still fits the column
function clip(text: string, max: number): string {
  return [...text].slice(0, max).join('');
}

/**
 * A picked place as the trip's name and destination text (TRIP-01b): the
 * name is the place ("Lisbon"), the destination adds where it is ("Lisbon,
 * Portugal").
 */
export function tripTextFromPlace(place: Pick<PlaceSuggestion, 'name' | 'description'>): {
  title: string;
  destination: string;
} {
  const where = place.description?.trim();
  return {
    title: clip(place.name.trim(), TRIP_LIMITS.title),
    destination: clip(where ? `${place.name.trim()}, ${where}` : place.name.trim(), TRIP_LIMITS.destination),
  };
}

export type DateRange = { startDate: string | null; endDate: string | null };

/**
 * The trip calendar's tap rule (#163). The first tap makes a one-day trip.
 * A later tap on a one-day trip sets the end. Any other tap (an earlier day,
 * or any day once a range is set) starts over with a one-day trip there.
 * Past dates work.
 */
export function nextRange(range: DateRange, tapped: string): DateRange {
  const { startDate, endDate } = range;
  if (startDate && endDate === startDate && tapped > startDate) {
    return { startDate, endDate: tapped };
  }
  return { startDate: tapped, endDate: tapped };
}

/**
 * A trip's dates as the frames write them, without the year unless it spans
 * two: "Oct 12 – 18", "Sep 29 – Oct 2", "Dec 30, 2026 – Jan 2, 2027", or
 * "Oct 12" for one day.
 */
export function tripRangeText(startDate: string, endDate: string): string {
  const [sy, sm, sd] = startDate.split('-').map(Number);
  const [ey, em, ed] = endDate.split('-').map(Number);
  if (startDate === endDate) return `${monthName(sm)} ${sd}`;
  if (sy !== ey) return `${monthName(sm)} ${sd}, ${sy} – ${monthName(em)} ${ed}, ${ey}`;
  if (sm !== em) return `${monthName(sm)} ${sd} – ${monthName(em)} ${ed}`;
  return `${monthName(sm)} ${sd} – ${ed}`;
}

// Under the calendar: "Oct 12 – 18 · 7 days"
export function tripRangeSummary(startDate: string, endDate: string): string {
  const days = tripDayCount(startDate, endDate);
  return `${tripRangeText(startDate, endDate)} · ${days} ${days === 1 ? 'day' : 'days'}`;
}

// postDates: visitedOn of the trip's posts, which have to stay within the dates
export function validateTripForm(values: TripFormValues, postDates: string[] = []): TripFormErrors {
  const errors: TripFormErrors = {};
  const title = values.title.trim();
  const destination = values.destination.trim();

  if (!title) errors.title = 'Add a trip name.';
  else if (charCount(title) > TRIP_LIMITS.title) errors.title = `Keep it under ${TRIP_LIMITS.title} characters.`;

  if (!destination) errors.destination = 'Pick where the trip is.';
  else if (charCount(destination) > TRIP_LIMITS.destination) {
    errors.destination = `Keep it under ${TRIP_LIMITS.destination} characters.`;
  }

  if (!values.startDate) errors.startDate = 'Pick the trip dates.';
  if (!values.endDate) errors.endDate = 'Pick the trip dates.';
  if (values.startDate && values.endDate) {
    if (values.endDate < values.startDate) {
      errors.endDate = "End date can't be before the start date.";
    } else {
      const outside = postDates.filter((date) => !isDateWithin(date, values.startDate!, values.endDate!));
      if (outside.length > 0) {
        errors.endDate = `${outside.length} ${outside.length === 1 ? 'post is' : 'posts are'} outside these dates. Move or delete ${outside.length === 1 ? 'it' : 'them'} first.`;
      }
    }
  }

  return errors;
}

export function hasErrors(errors: TripFormErrors): boolean {
  return Object.keys(errors).length > 0;
}

export function toCreateTripRequest(values: TripFormValues): CreateTripRequest {
  return {
    title: values.title.trim(),
    destination: values.destination.trim(),
    ...(values.locationId && { locationId: values.locationId }),
    startDate: values.startDate!,
    endDate: values.endDate!,
  };
}

// Only the fields that changed, plus the trip photo when it changed.
// A cleared place or photo is sent as null.
export function toUpdateTripRequest(
  initial: TripFormValues & { coverMediaId?: string | null },
  values: TripFormValues & { coverMediaId?: string | null },
): UpdateTripRequest {
  const next = toCreateTripRequest(values);
  const body: UpdateTripRequest = {};
  if (next.title !== initial.title.trim()) body.title = next.title;
  if (next.destination !== initial.destination.trim()) body.destination = next.destination;
  if (values.locationId !== initial.locationId) body.locationId = values.locationId;
  if (next.startDate !== initial.startDate) body.startDate = next.startDate;
  if (next.endDate !== initial.endDate) body.endDate = next.endDate;
  if ((values.coverMediaId ?? null) !== (initial.coverMediaId ?? null)) {
    body.coverMediaId = values.coverMediaId ?? null;
  }
  return body;
}

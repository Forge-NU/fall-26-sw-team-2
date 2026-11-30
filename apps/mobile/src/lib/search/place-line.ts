// The area under a place's name in search results (REB-9 #166, MAP-05c):
// "Lisbon, Portugal". No React, so node --test can import it.

import { COUNTRY_NAMES } from '@/lib/search/country-names';

let countryNames: Intl.DisplayNames | null | undefined;

/** "Portugal" for "PT": Intl when the runtime has it, else the table (Hermes doesn't) */
export function countryName(code: string | null): string | null {
  if (!code) return null;
  if (countryNames === undefined) {
    try {
      countryNames = new Intl.DisplayNames(['en'], { type: 'region' });
    } catch {
      countryNames = null;
    }
  }
  const upper = code.toUpperCase();
  try {
    const name = countryNames?.of(upper);
    // Intl names codes it doesn't know (ZZ) "Unknown Region"; the table returns null
    if (name && name !== upper && name !== 'Unknown Region') return name;
  } catch {
    // Not a region code Intl knows; try the table
  }
  return COUNTRY_NAMES[upper] ?? null;
}

/**
 * City, then country: "Lisbon, Portugal". Falls back to the region when the
 * country can't be named, and skips repeats ("Lisbon, Lisbon").
 */
export function placeAreaLine(place: { city: string | null; region: string | null; countryCode: string | null }): string {
  const parts = [place.city, countryName(place.countryCode) ?? place.region].filter((p): p is string => Boolean(p));
  return parts.filter((p, i) => parts.indexOf(p) === i).join(', ');
}

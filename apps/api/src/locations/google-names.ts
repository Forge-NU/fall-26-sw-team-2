import {
  CallHandler,
  ExecutionContext,
  Injectable,
  Logger,
  NestInterceptor,
} from '@nestjs/common';
import { from, Observable, switchMap } from 'rxjs';
import { GooglePlaceNotFoundError } from '../places/google-places.client';
import { PlacesService, type GoogleNames } from '../places/places.service';
import { GOOGLE_PROVIDER } from './custom-locations';
import { UNNAMED_PLACE } from './locations.service';

/** The name a place Google removed shows (LOC-7 #262) */
export const UNAVAILABLE_PLACE = 'Place no longer available';

// Place Details has no batch endpoint, and each call is Pro ($17 per 1,000
// after 5,000 free a month). A response names at most this many distinct
// Google places live, in the order it lists them; the rest show "Place".
// Feed, trip and saved pages are well under it; a zoomed-out map with
// hundreds of pins is what it's for.
export const MAX_LIVE_NAMES = 50;
// Parallel Place Details calls per response
const CONCURRENCY = 10;

type GoogleLocation = {
  provider: typeof GOOGLE_PROVIDER;
  providerPlaceId: string;
  name: string;
  address: string | null;
  city: string | null;
  region: string | null;
  countryCode: string | null;
  area: string | null;
  unavailable?: true;
};

function isGoogleLocation(value: unknown): value is GoogleLocation {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    v.provider === GOOGLE_PROVIDER &&
    typeof v.providerPlaceId === 'string' &&
    'name' in v
  );
}

/** Every LocationResponse-shaped object with provider 'google' in a body */
export function collectGoogleLocations(body: unknown): GoogleLocation[] {
  const found: GoogleLocation[] = [];
  const seen = new Set<object>();
  const walk = (value: unknown) => {
    if (typeof value !== 'object' || value === null || seen.has(value)) return;
    seen.add(value);
    if (value instanceof Date) return;
    if (isGoogleLocation(value)) found.push(value);
    for (const child of Array.isArray(value) ? value : Object.values(value))
      walk(child);
  };
  walk(body);
  return found;
}

async function mapLimit<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i]);
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, worker),
  );
  return results;
}

/**
 * Fills Google places' name, address and area into responses when they're
 * sent (LOC-8 #263). Google rows store none of these (LOC-7 #262), and
 * Google's terms don't allow caching them, so they're fetched from Google
 * for every response: one Place Details call per distinct place, in
 * parallel. If Google fails or the daily cap is hit, the place keeps its
 * fallback name ("Place") and the response still goes out.
 */
@Injectable()
export class GooglePlaceNamesService {
  private readonly logger = new Logger(GooglePlaceNamesService.name);

  constructor(private readonly places: PlacesService) {}

  async fill<T>(body: T): Promise<T> {
    const locations = collectGoogleLocations(body);
    if (locations.length === 0) return body;

    for (const location of locations) {
      if (location.unavailable) location.name = UNAVAILABLE_PLACE;
    }
    const ids = [
      ...new Set(
        locations.filter((l) => !l.unavailable).map((l) => l.providerPlaceId),
      ),
    ].slice(0, MAX_LIVE_NAMES);
    if (ids.length === 0) return body;

    let failed = 0;
    const names = new Map<string, GoogleNames>();
    await mapLimit(ids, CONCURRENCY, async (id) => {
      try {
        names.set(id, await this.places.googleNames(id));
      } catch (e) {
        // A place Google just removed: the refresh job will mark it; show
        // the fallback name for now
        if (!(e instanceof GooglePlaceNotFoundError)) failed += 1;
      }
    });
    if (failed > 0) {
      this.logger.warn(
        `Google names: ${failed} of ${ids.length} places fell back to "${UNNAMED_PLACE}"`,
      );
    }

    for (const location of locations) {
      const live = names.get(location.providerPlaceId);
      if (!live || location.unavailable) continue;
      Object.assign(location, live);
    }
    return body;
  }
}

/** Runs GooglePlaceNamesService.fill on every API response */
@Injectable()
export class GooglePlaceNamesInterceptor implements NestInterceptor {
  constructor(private readonly names: GooglePlaceNamesService) {}

  intercept(
    _context: ExecutionContext,
    next: CallHandler,
  ): Observable<unknown> {
    return next
      .handle()
      .pipe(switchMap((body: unknown) => from(this.names.fill(body))));
  }
}

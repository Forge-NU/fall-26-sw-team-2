import {
  BadGatewayException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';

const BASE_URL = 'https://places.googleapis.com/v1';
const TIMEOUT_MS = 8000;

// Places API (New) is billed per call. Stop at a daily cap so a busy day (or a
// bug that loops) degrades to "Place search is unavailable" instead of a
// bill. Google Cloud has its own daily quota as the backstop.
// GOOGLE_PLACES_DAILY_LIMIT overrides it.
const DEFAULT_DAILY_LIMIT = 1500;

const utcDay = (now: Date) => now.toISOString().slice(0, 10);

function dailyLimit(): number {
  const raw = process.env.GOOGLE_PLACES_DAILY_LIMIT?.trim();
  const value = raw ? Number(raw) : NaN;
  return Number.isFinite(value) && value >= 0 ? value : DEFAULT_DAILY_LIMIT;
}

/** Google said 400 (INVALID_ARGUMENT), e.g. a malformed place ID */
export class GooglePlacesBadRequestError extends BadGatewayException {
  constructor() {
    super('Place search failed');
  }
}

/** Google said 404: it doesn't know this place (any more) */
export class GooglePlaceNotFoundError extends NotFoundException {
  constructor() {
    super('Place not found');
  }
}

/**
 * The only code that calls Google Places API (New) (LOC-6 #261). The key is
 * GOOGLE_PLACES_API_KEY: apps/api/.env locally, the yuji/staging/google-places
 * secret on staging. It goes in a request header here and is never logged or
 * returned.
 *
 * Nothing Google returns is cached: Google's terms only allow keeping place
 * IDs, and coordinates for up to 30 days (docs/architecture/locations.md).
 * Every call names its fields (X-Goog-FieldMask), since the most expensive
 * field asked for prices the whole call.
 */
@Injectable()
export class GooglePlacesClient {
  private readonly logger = new Logger(GooglePlacesClient.name);
  // Requests sent to Google today (UTC), in memory: the API is one task
  private day = '';
  private requestsToday = 0;
  private warnedDay = '';

  /** Counts one request toward today's limit, or throws once it's used up */
  private spendRequest(): void {
    const today = utcDay(new Date());
    if (today !== this.day) {
      this.day = today;
      this.requestsToday = 0;
    }
    const limit = dailyLimit();
    if (this.requestsToday >= limit) {
      if (this.warnedDay !== today) {
        this.warnedDay = today;
        this.logger.warn(
          `Google Places daily limit of ${limit} requests reached for ${today}; place search is off until 00:00 UTC`,
        );
      }
      throw new ServiceUnavailableException('Place search is unavailable');
    }
    this.requestsToday += 1;
  }

  /** GET a Places path, e.g. `/places/{id}` for Place Details */
  get<T>(
    path: string,
    fieldMask: string,
    params: Record<string, string> = {},
  ): Promise<T> {
    const query = new URLSearchParams(params).toString();
    return this.send<T>(path + (query ? `?${query}` : ''), fieldMask, {
      method: 'GET',
    });
  }

  /** POST a Places method, e.g. `/places:autocomplete` */
  post<T>(path: string, fieldMask: string, body: unknown): Promise<T> {
    return this.send<T>(path, fieldMask, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  }

  private async send<T>(
    path: string,
    fieldMask: string,
    init: { method: 'GET' | 'POST'; body?: string },
  ): Promise<T> {
    const apiKey = process.env.GOOGLE_PLACES_API_KEY;
    if (!apiKey) {
      this.logger.error('GOOGLE_PLACES_API_KEY is not set');
      throw new ServiceUnavailableException('Place search is unavailable');
    }
    this.spendRequest();

    // Logged without the query string (session tokens, place IDs)
    const label = path.split('?')[0].replace(/^\/places\/[^/:]+/, '/places/…');
    let response: Response;
    try {
      response = await fetch(`${BASE_URL}${path}`, {
        ...init,
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': apiKey,
          'X-Goog-FieldMask': fieldMask,
        },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (e) {
      this.logger.warn(`Google Places ${label} failed: ${(e as Error).name}`);
      throw new BadGatewayException('Place search failed');
    }
    if (!response.ok) {
      this.logger.warn(`Google Places ${label} returned ${response.status}`);
      // A bad or restricted key, billing off, or quota used up: nothing the
      // app can fix by retrying
      if ([401, 403, 429].includes(response.status)) {
        throw new ServiceUnavailableException('Place search is unavailable');
      }
      if (response.status === 404) throw new GooglePlaceNotFoundError();
      if (response.status === 400) throw new GooglePlacesBadRequestError();
      throw new BadGatewayException('Place search failed');
    }
    return (await response.json()) as T;
  }
}

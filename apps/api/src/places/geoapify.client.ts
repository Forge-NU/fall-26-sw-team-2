import {
  BadGatewayException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { TtlCache } from './ttl-cache';

/** Geoapify said 400, e.g. "Invalid Place ID" from place details */
export class GeoapifyBadRequestError extends BadGatewayException {
  constructor() {
    super('Place search failed');
  }
}

const BASE_URL = 'https://api.geoapify.com';
const TIMEOUT_MS = 8000;

// Geoapify's terms allow storing and caching results. A day keeps a busy day
// inside the free tier (3,000 credits) and skips Geoapify's 0.5-1.3 s for
// repeat searches, without serving week-old opening data.
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const CACHE_MAX_ENTRIES = 1000;

// Geoapify's free tier is 3,000 credits a UTC day. Stop short of it so a busy
// day degrades to "Place search is unavailable" instead of failed requests or
// a bill. GEOAPIFY_DAILY_LIMIT overrides it.
const DEFAULT_DAILY_LIMIT = 2500;

const utcDay = (now: Date) => now.toISOString().slice(0, 10);

function dailyLimit(): number {
  const raw = process.env.GEOAPIFY_DAILY_LIMIT?.trim();
  const value = raw ? Number(raw) : NaN;
  return Number.isFinite(value) && value >= 0 ? value : DEFAULT_DAILY_LIMIT;
}

/**
 * The only code that calls Geoapify (LOC-4 #217). The key is
 * GEOAPIFY_API_KEY: apps/api/.env locally, Secrets Manager on staging. It is
 * added to the URL here and never logged or returned.
 */
@Injectable()
export class GeoapifyClient {
  private readonly logger = new Logger(GeoapifyClient.name);
  private readonly cache = new TtlCache<unknown>(
    CACHE_TTL_MS,
    CACHE_MAX_ENTRIES,
  );
  // Requests sent to Geoapify today (UTC), in memory: the API is one task
  private day = '';
  private requestsToday = 0;
  private warnedDay = '';

  /** Counts one request toward today's limit, or throws once it's used up */
  private spendCredit(): void {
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
          `Geoapify daily limit of ${limit} requests reached for ${today}; place search is off until 00:00 UTC`,
        );
      }
      throw new ServiceUnavailableException('Place search is unavailable');
    }
    this.requestsToday += 1;
  }

  /** GET a Geoapify path. Successful responses are cached by path and params. */
  async get<T>(path: string, params: Record<string, string>): Promise<T> {
    const query = new URLSearchParams(params);
    query.sort();
    const cacheKey = `${path}?${query}`;
    const cached = this.cache.get(cacheKey);
    if (cached !== undefined) return cached as T;

    const apiKey = process.env.GEOAPIFY_API_KEY;
    if (!apiKey) {
      this.logger.error('GEOAPIFY_API_KEY is not set');
      throw new ServiceUnavailableException('Place search is unavailable');
    }
    query.set('apiKey', apiKey);
    this.spendCredit();

    let response: Response;
    try {
      response = await fetch(`${BASE_URL}${path}?${query}`, {
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (e) {
      this.logger.warn(`Geoapify ${path} failed: ${(e as Error).name}`);
      throw new BadGatewayException('Place search failed');
    }
    if (!response.ok) {
      this.logger.warn(`Geoapify ${path} returned ${response.status}`);
      // A bad key or a used-up quota: nothing the app can fix by retrying
      if ([401, 402, 403, 429].includes(response.status)) {
        throw new ServiceUnavailableException('Place search is unavailable');
      }
      if (response.status === 400) throw new GeoapifyBadRequestError();
      throw new BadGatewayException('Place search failed');
    }
    const body = (await response.json()) as T;
    this.cache.set(cacheKey, body);
    return body;
  }
}

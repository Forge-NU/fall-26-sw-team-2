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
const CACHE_MAX_ENTRIES = 5000;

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

import { minutes, Throttle } from '@nestjs/throttler';

/**
 * At most `limit` requests a minute per user on this route. Tightens the
 * `long` throttler; `short` (30 per 10 s) still applies.
 */
export const PerMinute = (limit: number) =>
  Throttle({ long: { limit, ttl: minutes(1) } });

/** Geoapify-backed place search: each cache miss spends free-tier credits */
export const PLACES_PER_MINUTE = 30;
/** Resolving a place calls Geoapify details and writes a location row */
export const RESOLVE_PER_MINUTE = 20;
/** Presigned upload URLs */
export const UPLOADS_PER_MINUTE = 10;
/** Creating posts, comments, stories, follows, likes, saves and invites */
export const WRITES_PER_MINUTE = 30;
/** Search and map reads, the heaviest queries */
export const SEARCH_PER_MINUTE = 60;

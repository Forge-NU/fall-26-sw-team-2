import { Module } from '@nestjs/common';
import { minutes, seconds, ThrottlerModule } from '@nestjs/throttler';

/**
 * Rate limits for every signed-in route (SEC-1). Each limit counts per user
 * per route: UserThrottlerGuard keys requests by Clerk user id, and the
 * throttler keys by controller and handler. Routes that cost more (Geoapify,
 * uploads, writes) tighten `long` with PerMinute from ./throttle.ts.
 *
 * Counters are in memory, which fits the single API task. More tasks would
 * each count on their own.
 *
 * Off under Jest (NODE_ENV=test) so e2e suites that make many requests as one
 * user don't trip it; THROTTLE_IN_TESTS=true turns it back on.
 */
@Module({
  imports: [
    ThrottlerModule.forRoot({
      throttlers: [
        { name: 'short', ttl: seconds(10), limit: 30 },
        { name: 'long', ttl: minutes(10), limit: 600 },
      ],
      skipIf: () =>
        process.env.NODE_ENV === 'test' &&
        process.env.THROTTLE_IN_TESTS !== 'true',
    }),
  ],
})
export class RateLimitModule {}

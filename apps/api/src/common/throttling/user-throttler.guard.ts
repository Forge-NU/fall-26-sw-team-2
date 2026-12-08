import { Injectable } from '@nestjs/common';
import { ThrottlerException, ThrottlerGuard } from '@nestjs/throttler';

export const TOO_MANY_REQUESTS_MESSAGE =
  'Too many requests. Try again in a minute.';

/**
 * Rate limits by signed-in user rather than IP, since testers on one network
 * share an address. Put it after ClerkAuthGuard, which sets req.user:
 *
 *   @UseGuards(ClerkAuthGuard, UserThrottlerGuard)
 *
 * It isn't an APP_GUARD because global guards run before controller guards,
 * before req.user is set.
 */
@Injectable()
export class UserThrottlerGuard extends ThrottlerGuard {
  protected getTracker(req: {
    user?: { userId?: string };
    ip?: string;
  }): Promise<string> {
    return Promise.resolve(req.user?.userId ?? req.ip ?? 'unknown');
  }

  protected throwThrottlingException(): Promise<void> {
    throw new ThrottlerException(TOO_MANY_REQUESTS_MESSAGE);
  }
}

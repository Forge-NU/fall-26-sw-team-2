import {
  CanActivate,
  Controller,
  ExecutionContext,
  Get,
  INestApplication,
  Injectable,
  UseGuards,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import { HttpExceptionFilter } from '../filters/http-exception.filter';
import { RateLimitModule } from './rate-limit.module';
import { PerMinute } from './throttle';
import {
  TOO_MANY_REQUESTS_MESSAGE,
  UserThrottlerGuard,
} from './user-throttler.guard';

// Stands in for ClerkAuthGuard: the user comes from a header
@Injectable()
class FakeAuthGuard implements CanActivate {
  canActivate(context: ExecutionContext) {
    const req = context
      .switchToHttp()
      .getRequest<{ headers: Record<string, string>; user?: object }>();
    const userId = req.headers['x-user'];
    if (userId) req.user = { userId };
    return true;
  }
}

@Controller()
@UseGuards(FakeAuthGuard, UserThrottlerGuard)
class TestController {
  @Get('open')
  open() {
    return 'ok';
  }

  @Get('tight')
  @PerMinute(2)
  tight() {
    return 'ok';
  }
}

describe('UserThrottlerGuard', () => {
  describe('tracker', () => {
    // getTracker is protected; reach it without a module
    const getTracker = (req: object) =>
      (
        UserThrottlerGuard.prototype as unknown as {
          getTracker(req: object): Promise<string>;
        }
      ).getTracker(req);

    it('keys a signed-in request by user id, not IP', async () => {
      await expect(
        getTracker({ user: { userId: 'user_1' }, ip: '10.0.0.1' }),
      ).resolves.toBe('user_1');
    });

    it('falls back to the IP without a user', async () => {
      await expect(getTracker({ ip: '10.0.0.1' })).resolves.toBe('10.0.0.1');
    });
  });

  describe('over HTTP', () => {
    let app: INestApplication<App>;
    const original = process.env.THROTTLE_IN_TESTS;

    beforeAll(async () => {
      process.env.THROTTLE_IN_TESTS = 'true';
      const moduleRef = await Test.createTestingModule({
        imports: [RateLimitModule],
        controllers: [TestController],
        providers: [FakeAuthGuard],
      }).compile();
      app = moduleRef.createNestApplication();
      app.useGlobalFilters(new HttpExceptionFilter());
      await app.init();
    });

    afterAll(async () => {
      await app.close();
      if (original === undefined) delete process.env.THROTTLE_IN_TESTS;
      else process.env.THROTTLE_IN_TESTS = original;
    });

    const get = (path: string, user: string) =>
      request(app.getHttpServer()).get(path).set('x-user', user);

    it('limits each user on their own, with a 429 through the filter', async () => {
      await get('/tight', 'alice').expect(200);
      await get('/tight', 'alice').expect(200);
      const res = await get('/tight', 'alice').expect(429);
      expect(res.body).toMatchObject({
        statusCode: 429,
        message: TOO_MANY_REQUESTS_MESSAGE,
        error: 'Too Many Requests',
        path: '/tight',
      });
      expect(res.headers['retry-after-long']).toBeDefined();

      // Another user (same IP) still has their own budget
      await get('/tight', 'bob').expect(200);
    });

    it('applies the default 30 per 10 s to other routes', async () => {
      for (let i = 0; i < 30; i++) await get('/open', 'carol').expect(200);
      await get('/open', 'carol').expect(429);
    });
  });
});

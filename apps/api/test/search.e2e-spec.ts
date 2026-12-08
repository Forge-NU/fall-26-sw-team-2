import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { Test } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import { Pool } from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { Prisma, PrismaClient } from '../src/generated/prisma/client';
import { PrismaService } from '../src/prisma/prisma.service';
import { StorageService } from '../src/storage/storage.service';
import { SearchModule } from '../src/search/search.module';
import { refreshLocationRatings } from '../src/locations/location-ratings';
import { PostsService } from '../src/posts/posts.service';
import { TripsService } from '../src/trips/trips.service';
import { SearchService } from '../src/search/search.service';
import { RateLimitModule } from '../src/common/throttling/rate-limit.module';
import { SearchPage, SearchPreview, SearchType } from 'shared-types';

jest.mock('../src/auth/clerk.client', () => ({
  clerkClient: {
    authenticateRequest: jest.fn((incoming: Request) =>
      Promise.resolve({
        isAuthenticated:
          incoming.headers.get('authorization') === 'Bearer search-test',
        toAuth: () => ({ userId: 'search-viewer' }),
      }),
    ),
  },
}));

// Requires a migrated test DB. Fixtures live in a private schema and are removed.
const url = process.env.SEARCH_TEST_DATABASE_URL;
const describeDatabase = url ? describe : describe.skip;
describeDatabase('Advanced search HTTP + PostgreSQL', () => {
  const schema = `search_test_${randomUUID().replaceAll('-', '')}`;
  let pool: Pool;
  let prisma: PrismaClient;
  let app: INestApplication<App>;
  let service: SearchService;
  let postsService: PostsService;
  let tripsService: TripsService;
  const trips = Array.from({ length: 7 }, () => randomUUID());
  const locations = Array.from({ length: 4 }, () => randomUUID());
  const posts = Array.from({ length: 8 }, () => randomUUID());
  let queryCount = 0;

  beforeAll(async () => {
    pool = new Pool({ connectionString: url });
    await pool.query(`CREATE SCHEMA "${schema}"`);
    const client = await pool.connect();
    try {
      await client.query(`SET search_path TO "${schema}", public`);
      const migrations = join(__dirname, '../prisma/migrations');
      for (const name of readdirSync(migrations)
        .filter((name) => /^\d/.test(name))
        .sort()) {
        await client.query(
          readFileSync(join(migrations, name, 'migration.sql'), 'utf8'),
        );
      }
    } finally {
      await client.query('RESET search_path');
      client.release();
    }
    const counted = new PrismaClient({
      adapter: new PrismaPg(
        { connectionString: url, options: `-c search_path=${schema},public` },
        { schema },
      ),
      log: [{ emit: 'event', level: 'query' }],
    });
    counted.$on('query', () => {
      queryCount += 1;
    });
    prisma = counted;
    await prisma.user.createMany({
      data: ['search-owner', 'search-viewer'].map((id) => ({
        id,
        email: `${id}@example.com`,
        username: id,
        firstName: 'Lisbon',
        lastName: 'Traveler',
      })),
    });
    await prisma.follow.create({
      data: { followerId: 'search-viewer', followingId: 'search-owner' },
    });
    await prisma.location.createMany({
      data: locations.map((id, i) => ({
        id,
        provider: i === 3 ? 'custom' : 'geoapify',
        providerPlaceId: id,
        name: 'Lisbon place',
        city: 'Lisbon',
        region: 'Lisbon',
        latitude: i === 2 ? 55 : 38.7,
        longitude: i === 2 ? 12 : -9.2,
        category: i === 0 ? ('food' as const) : null,
      })),
    });
    await prisma.trip.createMany({
      data: trips.map((id, i) => ({
        id,
        ownerId: i === 6 ? 'search-viewer' : 'search-owner',
        title: 'Lisbon trip',
        destination: 'Lisbon',
        startDate: new Date(i === 4 ? '2026-06-01' : '2026-09-12'),
        endDate: new Date(i === 4 ? '2026-06-05' : '2026-09-16'),
        status: i >= 5 ? 'draft' : 'published',
        publishedAt: i >= 5 ? null : new Date('2026-10-01T00:00:00Z'),
        createdAt: new Date('2026-09-01T00:00:00Z'),
      })),
    });
    await prisma.post.createMany({
      data: posts.map((id, i) => ({
        id,
        tripId: trips[Math.min(i, 6)],
        locationId:
          i === 7
            ? null
            : locations[i === 2 ? 2 : i === 3 ? 3 : i >= 5 ? 1 : 0],
        customLocationName: i === 7 ? 'Lisbon kitchen' : null,
        caption: 'Lisbon photo',
        rating: i === 0 || i === 5 ? 5 : i === 1 ? 4 : i === 2 ? 3 : null,
        visitedOn: new Date(i === 4 ? '2026-06-02' : '2026-09-13'),
        createdAt: new Date('2026-09-20T00:00:00Z'),
      })),
    });
    await prisma.$transaction((tx) => refreshLocationRatings(tx, locations));
    const module = await Test.createTestingModule({
      imports: [SearchModule, RateLimitModule],
    })
      .overrideProvider(PrismaService)
      .useValue(prisma)
      .overrideProvider(StorageService)
      .useValue({
        deleteObjects: () => Promise.resolve(),
        getReadUrl: (key: string) =>
          Promise.resolve(`https://media.invalid/${key}`),
      })
      .compile();
    app = module.createNestApplication<App>();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(
      new ValidationPipe({
        transform: true,
        whitelist: true,
        forbidNonWhitelisted: true,
      }),
    );
    await app.init();
    service = module.get(SearchService);
    postsService = module.get(PostsService);
    tripsService = module.get(TripsService);
  });
  afterAll(async () => {
    await app?.close();
    await prisma?.$disconnect();
    if (pool) {
      await pool.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
      await pool.end();
    }
  });
  const get = (query: Record<string, string | number>) =>
    request(app.getHttpServer())
      .get('/api/search')
      .set('Authorization', 'Bearer search-test')
      .query(query);

  it('registers exactly /api/search and enforces authentication', async () => {
    await request(app.getHttpServer()).get('/api/search?q=Lisbon').expect(401);
    await get({ q: 'Lisbon' }).expect(200);
    await request(app.getHttpServer())
      .get('/api/api/search?q=Lisbon')
      .expect(404);
  });
  it('returns four preview sections capped at three, including follow state', async () => {
    const response = await get({ q: 'Lisbon' }).expect(200);
    const body = response.body as SearchPreview;
    expect(Object.keys(body).sort()).toEqual([
      'people',
      'places',
      'posts',
      'trips',
    ]);
    expect(body.trips).toHaveLength(3);
    expect(body.posts).toHaveLength(3);
    expect(
      body.people.find((user) => user.id === 'search-owner')?.isFollowing,
    ).toBe(true);
    expect(body.places.map((place) => place.id)).toEqual(
      [locations[2], locations[0]].sort().reverse(),
    );
    expect(
      body.places.find((place) => place.id === locations[0])?.postCount,
    ).toBe(3);
    expect(
      body.places.find((place) => place.id === locations[0])?.rating,
    ).toEqual({ average: 4.5, count: 2 });
    expect(
      body.people.find((user) => user.id === 'search-owner'),
    ).toMatchObject({ followerCount: 1, followingCount: 0 });
  });
  it('returns empty results for short queries', async () => {
    const response = await get({ q: ' L ' }).expect(200);
    expect(response.body).toEqual({
      people: [],
      places: [],
      trips: [],
      posts: [],
    });
  });
  it('combines date overlap and distance filters without leaking even own drafts', async () => {
    const response = await get({
      q: 'Lisbon',
      type: 'trips',
      from: '2026-09-15',
      to: '2026-09-15',
      lat: 38.7,
      lng: -9.2,
      radiusKm: 10,
    }).expect(200);
    expect(
      (response.body as SearchPage<'trips'>).items
        .map((item) => item.id)
        .sort(),
    ).toEqual([trips[0], trips[1], trips[3]].sort());
    const postResponse = await get({
      q: 'Lisbon',
      type: 'posts',
      from: '2026-09-13',
      to: '2026-09-13',
      lat: 38.7,
      lng: -9.2,
      radiusKm: 10,
    }).expect(200);
    expect(
      (postResponse.body as SearchPage<'posts'>).items
        .map((item) => item.id)
        .sort(),
    ).toEqual([posts[0], posts[1], posts[3]].sort());
  });
  it.each(['relevance', 'newest'] as const)(
    'pages tied sort keys without missing or repeated rows (%s)',
    async (sort) => {
      for (const type of [
        'people',
        'places',
        'trips',
        'posts',
      ] as SearchType[]) {
        const full = await service.page('search-viewer', type, {
          q: 'Lisbon',
          sort,
          limit: 50,
        });
        const seen: string[] = [];
        let cursor: string | undefined;
        do {
          const page = await service.page('search-viewer', type, {
            q: 'Lisbon',
            sort,
            limit: 1,
            cursor,
          });
          seen.push(...page.items.map((item) => item.id));
          cursor = page.nextCursor ?? undefined;
        } while (cursor && seen.length < 20);
        expect(seen).toEqual(full.items.map((item) => item.id));
        expect(new Set(seen).size).toBe(seen.length);
      }
    },
  );
  it('rejects cursor reuse across filters, viewers and sorts', async () => {
    const page = await service.page('search-viewer', 'trips', {
      q: 'Lisbon',
      limit: 1,
    });
    for (const query of [
      { q: 'Lisbon', sort: 'newest' as const },
      { q: 'Lisbon', from: '2026-09-01' },
      { q: 'other' },
    ]) {
      await expect(
        service.page('search-viewer', 'trips', {
          ...query,
          cursor: page.nextCursor!,
        }),
      ).rejects.toThrow('Invalid search cursor');
    }
    await expect(
      service.page('search-owner', 'trips', {
        q: 'Lisbon',
        cursor: page.nextCursor!,
      }),
    ).rejects.toThrow('Invalid search cursor');
  });
  it('rejects invalid filter combinations with 400', async () => {
    for (const filters of [
      { radiusKm: 10 },
      { minRating: 6 },
      { from: '2026-09-20', to: '2026-09-01' },
      { from: '2026-02-30' },
      { cursor: 'bad!' },
    ]) {
      await get({ q: 'Lisbon', type: 'posts', ...filters }).expect(400);
    }
  });
  it('filters real place averages and excludes ratings in drafts', async () => {
    const response = await get({
      q: 'Lisbon',
      type: 'places',
      minRating: 4,
      lat: 38.7,
      lng: -9.2,
      radiusKm: 10,
    }).expect(200);
    expect((response.body as SearchPage<'places'>).items).toEqual([
      expect.objectContaining({
        id: locations[0],
        rating: { average: 4.5, count: 2 },
      }),
    ]);
    const result = await get({
      q: 'Lisbon',
      type: 'posts',
      minRating: 4.5,
      lat: 38.7,
      lng: -9.2,
      radiusKm: 10,
    }).expect(200);
    expect(
      (result.body as SearchPage<'posts'>).items.map((item) => item.id).sort(),
    ).toEqual([posts[0], posts[1], posts[4]].sort());
    const dated = await get({
      q: 'Lisbon',
      type: 'posts',
      minRating: 4.5,
      lat: 38.7,
      lng: -9.2,
      radiusKm: 10,
      from: '2026-09-13',
      to: '2026-09-13',
    }).expect(200);
    expect(
      (dated.body as SearchPage<'posts'>).items.map((item) => item.id).sort(),
    ).toEqual([posts[0], posts[1]].sort());
    await get({ q: 'Lisbon', type: 'places', minRating: 5 }).expect(200, {
      items: [],
      nextCursor: null,
    });
  });
  it('filters places by category (MAP-2)', async () => {
    const food = await get({
      q: 'Lisbon',
      type: 'places',
      category: 'food',
    }).expect(200);
    expect(
      (food.body as SearchPage<'places'>).items.map((item) => item.id),
    ).toEqual([locations[0]]);
    await get({ q: 'Lisbon', type: 'places', category: 'hotels' }).expect(200, {
      items: [],
      nextCursor: null,
    });
    await get({ q: 'Lisbon', type: 'places', category: 'bars' }).expect(400);
  });
  it('reflects rating edits, clearing and trip publication in search', async () => {
    await postsService.update('search-owner', posts[0], { rating: 1 });
    const lowered = await service.page('search-viewer', 'places', {
      q: 'Lisbon',
      minRating: 4,
    });
    expect(lowered.items).toEqual([]);
    await postsService.update('search-owner', posts[0], { rating: null });
    const cleared = await service.page('search-viewer', 'places', {
      q: 'Lisbon',
      minRating: 4,
    });
    expect(cleared.items).toEqual([
      expect.objectContaining({
        id: locations[0],
        rating: { average: 4, count: 1 },
      }),
    ]);
    await tripsService.publish('search-owner', trips[5]);
    const published = await service.page('search-viewer', 'places', {
      q: 'Lisbon',
      minRating: 5,
    });
    expect(published.items).toEqual([
      expect.objectContaining({
        id: locations[1],
        rating: { average: 5, count: 1 },
      }),
    ]);
  });
  it('loads a page in the same number of queries whatever its size', async () => {
    await prisma.user.createMany({
      data: [1, 2, 3, 4].map((n) => ({
        id: `batch-user-${n}`,
        email: `batch${n}@example.com`,
        username: `batch${n}`,
        firstName: 'Batch',
        lastName: 'Person',
      })),
    });
    const queriesFor = async (
      type: SearchType,
      q: string,
      limit: number,
    ): Promise<number> => {
      queryCount = 0;
      const page = await service.page('search-viewer', type, { q, limit });
      expect(page.items).toHaveLength(limit);
      return queryCount;
    };
    for (const [type, q, small, large] of [
      ['people', 'Batch Person', 1, 4],
      ['trips', 'Lisbon trip', 1, 4],
      ['posts', 'Lisbon photo', 1, 4],
      ['places', 'Lisbon place', 1, 2],
    ] as const) {
      expect({ type, queries: await queriesFor(type, q, large) }).toEqual({
        type,
        queries: await queriesFor(type, q, small),
      });
    }
  });
  it('skips a result deleted between ranking and loading instead of failing', async () => {
    const doomed = await prisma.trip.create({
      data: {
        ownerId: 'search-owner',
        title: 'Vanishing Lisbon trip',
        destination: 'Lisbon',
        startDate: new Date('2026-09-12'),
        endDate: new Date('2026-09-16'),
        status: 'published',
        publishedAt: new Date('2026-10-01T00:00:00Z'),
      },
    });
    // Search calls $queryRaw once with the ranking SQL; delete the trip after
    // it is ranked but before the page loads it.
    const rank = prisma.$queryRaw.bind(prisma) as (
      sql: Prisma.Sql,
    ) => Promise<unknown>;
    const rankThenDelete = async (sql: Prisma.Sql) => {
      const rows = await rank(sql);
      await prisma.trip.delete({ where: { id: doomed.id } });
      return rows;
    };
    const spy = jest
      .spyOn(prisma, '$queryRaw')
      .mockImplementationOnce(
        rankThenDelete as unknown as typeof prisma.$queryRaw,
      );
    try {
      const response = await get({ q: 'Vanishing Lisbon', type: 'trips' });
      expect(response.status).toBe(200);
      const ids = (response.body as SearchPage<'trips'>).items.map(
        (item) => item.id,
      );
      expect(ids).not.toContain(doomed.id);
      expect(ids.length).toBeGreaterThan(0);
    } finally {
      spy.mockRestore();
    }
  });
  it('leaves out users who have not finished onboarding', async () => {
    // The Clerk webhook creates the row before onboarding picks a username.
    await prisma.user.create({
      data: {
        id: 'onboarding-user',
        email: 'onboarding@example.com',
        username: null,
        firstName: 'Onboarding',
        lastName: 'Pending',
      },
    });
    const page = await service.page('search-viewer', 'people', {
      q: 'Onboarding Pending',
    });
    expect(page.items.map((item) => item.id)).not.toContain('onboarding-user');
  });
  it('continues from the sort key when the cursor row has been deleted', async () => {
    await prisma.user.createMany({
      data: [1, 2, 3].map((n) => ({
        id: `cursor-user-${n}`,
        email: `cursor${n}@example.com`,
        username: `cursor${n}`,
        firstName: 'Cursor',
        lastName: 'Fixture',
        createdAt: new Date('2026-01-01'),
      })),
    });
    const first = await service.page('search-viewer', 'people', {
      q: 'Cursor Fixture',
      limit: 1,
    });
    await prisma.user.delete({ where: { id: first.items[0].id } });
    const remaining = await service.page('search-viewer', 'people', {
      q: 'Cursor Fixture',
      cursor: first.nextCursor!,
    });
    expect(remaining.items).toHaveLength(2);
    expect(remaining.items.some((item) => item.id === first.items[0].id)).toBe(
      false,
    );
  });
});

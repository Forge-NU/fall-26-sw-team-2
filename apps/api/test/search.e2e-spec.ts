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
import { GooglePlacesClient } from '../src/places/google-places.client';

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
  // Google Text Search (LOC-9): no places unless a test says otherwise
  const googlePost = jest.fn<Promise<unknown>, [string, string, unknown]>(() =>
    Promise.resolve({}),
  );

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
      .overrideProvider(GooglePlacesClient)
      .useValue({ get: jest.fn(), post: googlePost })
      .overrideProvider(StorageService)
      .useValue({
        deleteObjects: () => Promise.resolve(),
        getReadUrl: (key: string) =>
          Promise.resolve(`https://media.invalid/${key}`),
      })
      .compile();
    app = module.createNestApplication();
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
    const invalid: Record<string, string | number>[] = [
      { radiusKm: 10 },
      { minRating: 6 },
      { from: '2026-09-20', to: '2026-09-01' },
      { from: '2026-02-30' },
      { cursor: 'bad!' },
    ];
    for (const filters of invalid) {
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
  // Google rows store no name (LOC-7), so search asks Google for the text's
  // place IDs and matches those (LOC-9 #264)
  describe('Google places (LOC-9)', () => {
    const tatte = randomUUID();
    const tatteBackBay = randomUUID();
    const tatteStored = randomUUID();
    const tattePosts = [randomUUID(), randomUUID()];
    const kitchenPost = randomUUID();
    const textSearch = (...ids: string[]) =>
      googlePost.mockResolvedValue({ places: ids.map((id) => ({ id })) });

    beforeAll(async () => {
      const fetched = new Date();
      await prisma.location.createMany({
        data: [
          {
            id: tatte,
            provider: 'google',
            providerPlaceId: 'ChIJ_tatte_harvard_square',
            name: null,
            latitude: 42.3726,
            longitude: -71.117,
            coordinatesFetchedAt: fetched,
            category: 'food',
          },
          {
            id: tatteBackBay,
            provider: 'google',
            providerPlaceId: 'ChIJ_tatte_back_bay',
            name: null,
            latitude: 42.3497,
            longitude: -71.0782,
            coordinatesFetchedAt: fetched,
            category: 'food',
          },
          // An older Geoapify row, still matched by its stored name
          {
            id: tatteStored,
            provider: 'geoapify',
            providerPlaceId: 'w123456789',
            name: 'Tatte Bakery Fenway',
            city: 'Boston',
            latitude: 42.345,
            longitude: -71.1,
            category: 'food',
          },
        ],
      });
      await prisma.post.createMany({
        data: [
          {
            id: tattePosts[0],
            tripId: trips[0],
            locationId: tatte,
            caption: 'Morning pastry',
            rating: 5,
            visitedOn: new Date('2026-09-13'),
          },
          {
            id: tattePosts[1],
            tripId: trips[1],
            locationId: tatteBackBay,
            caption: 'Shakshuka',
            rating: 3,
            visitedOn: new Date('2026-09-13'),
          },
          {
            id: randomUUID(),
            tripId: trips[2],
            locationId: tatteStored,
            caption: 'Latte',
            visitedOn: new Date('2026-09-13'),
          },
          {
            id: kitchenPost,
            tripId: trips[3],
            customLocationName: 'Tatte test kitchen',
            caption: 'Sneak peek',
            visitedOn: new Date('2026-09-13'),
          },
        ],
      });
      await prisma.$transaction((tx) =>
        refreshLocationRatings(tx, [tatte, tatteBackBay, tatteStored]),
      );
    });
    beforeEach(() => googlePost.mockClear());
    afterAll(() => googlePost.mockImplementation(() => Promise.resolve({})));

    const ids = (body: unknown) =>
      (body as SearchPage<'places' | 'posts'>).items.map((item) => item.id);

    it("finds Google places by Google's answer, in Google's order, with stored-name places merged in", async () => {
      textSearch(
        'ChIJ_tatte_back_bay',
        'ChIJ_not_on_yuji',
        'ChIJ_tatte_harvard_square',
      );
      const response = await get({ q: 'Tatte', type: 'places' }).expect(200);
      expect(ids(response.body)).toEqual([tatteBackBay, tatte, tatteStored]);
      expect(googlePost).toHaveBeenCalledTimes(1);
      const [path, fields, body] = googlePost.mock.calls[0];
      expect([path, fields]).toEqual(['/places:searchText', 'places.id']);
      expect(body).toMatchObject({ textQuery: 'Tatte' });
    });

    // A Google score must fit the cursor's 6 decimals, or page 2 is a 400
    it('pages past Google places one at a time', async () => {
      textSearch('ChIJ_tatte_back_bay', 'ChIJ_tatte_harvard_square');
      for (const type of ['places', 'posts'] as const) {
        const full = await get({ q: 'Tatte', type, limit: 50 }).expect(200);
        const seen: string[] = [];
        let cursor: string | undefined;
        do {
          const page = await get({
            q: 'Tatte',
            type,
            limit: 1,
            ...(cursor && { cursor }),
          }).expect(200);
          seen.push(...ids(page.body));
          cursor =
            (page.body as SearchPage<typeof type>).nextCursor ?? undefined;
        } while (cursor && seen.length < 20);
        expect(seen).toEqual(ids(full.body));
        expect(seen).toEqual(
          expect.arrayContaining(
            type === 'places' ? [tatteBackBay, tatte] : tattePosts,
          ),
        );
      }
    });

    it('keeps the distance, rating and category filters on Google places', async () => {
      textSearch('ChIJ_tatte_harvard_square', 'ChIJ_tatte_back_bay');
      // Harvard Square, 1 km: Back Bay (4 km away) and Fenway drop out
      const near = await get({
        q: 'Tatte',
        type: 'places',
        lat: 42.3736,
        lng: -71.1189,
        radiusKm: 1,
      }).expect(200);
      expect(ids(near.body)).toEqual([tatte]);
      expect(googlePost.mock.calls[0][2]).toMatchObject({
        locationBias: { circle: { radius: 1000 } },
      });
      const rated = await get({
        q: 'Tatte',
        type: 'places',
        minRating: 4,
      }).expect(200);
      expect(ids(rated.body)).toEqual([tatte]);
      await get({ q: 'Tatte', type: 'places', category: 'hotels' }).expect(
        200,
        { items: [], nextCursor: null },
      );
    });

    it('finds posts at those places alongside caption and custom name matches', async () => {
      textSearch('ChIJ_tatte_harvard_square', 'ChIJ_tatte_back_bay');
      const response = await get({ q: 'Tatte', type: 'posts' }).expect(200);
      const found = ids(response.body);
      expect(found).toEqual(
        expect.arrayContaining([...tattePosts, kitchenPost]),
      );
      // Google's first place before its second
      expect(found.indexOf(tattePosts[0])).toBeLessThan(
        found.indexOf(tattePosts[1]),
      );
      const near = await get({
        q: 'Tatte',
        type: 'posts',
        lat: 42.3736,
        lng: -71.1189,
        radiusKm: 1,
      }).expect(200);
      expect(ids(near.body)).toEqual([tattePosts[0]]);
    });

    it('makes one Google call per search, and none when no tab needs it', async () => {
      textSearch('ChIJ_tatte_harvard_square');
      const preview = (await get({ q: 'Tatte' }).expect(200))
        .body as SearchPreview;
      expect(preview.places.map((p) => p.id)).toContain(tatte);
      expect(preview.posts.map((p) => p.id)).toContain(tattePosts[0]);
      expect(googlePost).toHaveBeenCalledTimes(1);
      await get({ q: 'Tatte', type: 'trips' }).expect(200);
      await get({ q: 'Tatte', type: 'people' }).expect(200);
      await get({ q: 'Ta', type: 'places' }).expect(200);
      expect(googlePost).toHaveBeenCalledTimes(1);
    });

    it('still answers from stored names when Google fails', async () => {
      googlePost.mockRejectedValue(new Error('Place search is unavailable'));
      const response = await get({ q: 'Tatte', type: 'places' }).expect(200);
      expect(ids(response.body)).toEqual([tatteStored]);
    });
  });
});

import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import type {
  LocationResponse,
  PaginatedResponse,
  PostResponse,
  SavedPlaceResponse,
  TripResponse,
} from 'shared-types';
import type { Location, User } from '../src/generated/prisma/client';
import { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, createTestUser } from './utils/test-app';

// Uses DATABASE_URL like the existing likes/saves suite; CI runs this against
// a migrated, throwaway PostgreSQL database. No opt-in variable skips it.
describe('Saved places HTTP + PostgreSQL', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let saver: User;
  let other: User;
  let places: Location[];
  let custom: Location;
  const http = () => request(app.getHttpServer());
  const as = (user: User) => ({ 'x-test-user': user.id });
  const path = (id: string) => `/api/locations/${id}/save`;
  const list = (user = saver, query: Record<string, string | number> = {}) =>
    http().get('/api/me/saved/places').set(as(user)).query(query);
  const page = (body: unknown) => body as PaginatedResponse<SavedPlaceResponse>;

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    saver = await createTestUser(prisma, 'place_saver');
    other = await createTestUser(prisma, 'other_saver');
    places = await Promise.all(
      [0, 1, 2, 3].map((i) =>
        prisma.location.create({
          data: {
            provider: 'geoapify',
            providerPlaceId: randomUUID(),
            name: `Saved place ${i}`,
            latitude: 38.7,
            longitude: -9.2,
            city: 'Lisbon',
            countryCode: 'PT',
          },
        }),
      ),
    );
    custom = await prisma.location.create({
      data: {
        provider: 'custom',
        providerPlaceId: randomUUID(),
        name: 'Dropped pin',
        latitude: 38.7,
        longitude: -9.2,
        createdBy: saver.id,
      },
    });
  });
  afterEach(async () => {
    await prisma.placeSave.deleteMany({
      where: { userId: { in: [saver.id, other.id] } },
    });
  });
  afterAll(async () => {
    await prisma.user.deleteMany({
      where: { id: { in: [saver.id, other.id] } },
    });
    await prisma.location.deleteMany({
      where: { id: { in: [...places.map((place) => place.id), custom.id] } },
    });
    await app.close();
  });

  it('includes viewer save state in posts, trips and search, including joined Buckets', async () => {
    const trip = await prisma.trip.create({
      data: {
        ownerId: other.id,
        title: 'Saved place trip',
        destination: 'Lisbon',
        locationId: places[0].id,
        startDate: new Date('2026-11-01'),
        endDate: new Date('2026-11-03'),
        status: 'published',
        publishedAt: new Date(),
      },
    });
    try {
      const post = await prisma.post.create({
        data: {
          tripId: trip.id,
          locationId: places[0].id,
          caption: 'Saved place post',
          visitedOn: new Date('2026-11-02'),
        },
      });
      await prisma.tripBucketItem.create({
        data: {
          tripId: trip.id,
          locationId: places[0].id,
          addedById: other.id,
        },
      });
      const check = async (user: User, expected: boolean) => {
        for (const route of [
          `/api/posts/${post.id}`,
          `/api/trips/${trip.id}`,
        ]) {
          const response = await http().get(route).set(as(user)).expect(200);
          expect(
            (response.body as PostResponse | TripResponse).location?.savedByMe,
          ).toBe(expected);
        }
        for (const type of ['places', 'posts', 'trips']) {
          const response = await http()
            .get('/api/search')
            .set(as(user))
            .query({ q: 'Saved place', type })
            .expect(200);
          const id =
            type === 'places'
              ? places[0].id
              : type === 'posts'
                ? post.id
                : trip.id;
          const item = (
            response.body as PaginatedResponse<
              LocationResponse | PostResponse | TripResponse
            >
          ).items.find((row: { id: string }) => row.id === id);
          expect(item).toBeDefined();
          expect(
            (type === 'places'
              ? (item as LocationResponse)
              : (item as PostResponse | TripResponse).location
            )?.savedByMe,
          ).toBe(expected);
        }
      };
      await check(saver, false);
      await check(other, true);
      await http().post(path(places[0].id)).set(as(saver)).expect(200);
      await check(saver, true);
      await http().delete(path(places[0].id)).set(as(saver)).expect(200);
      await check(saver, false);
      await prisma.tripMember.create({
        data: { tripId: trip.id, userId: saver.id },
      });
      await check(saver, true);
      await http().post(path(places[0].id)).set(as(saver)).expect(200);
      await http().delete(path(places[0].id)).set(as(saver)).expect(200);
      await check(saver, true);
      await prisma.tripMember.delete({
        where: { tripId_userId: { tripId: trip.id, userId: saver.id } },
      });
      await check(saver, false);
    } finally {
      await prisma.trip.delete({ where: { id: trip.id } });
    }
  });

  it('includes viewer save state on the map place sheet', async () => {
    const detail = async () =>
      (
        (
          await http()
            .get(`/api/locations/${places[1].id}`)
            .set(as(saver))
            .expect(200)
        ).body as LocationResponse
      ).savedByMe;
    expect(await detail()).toBe(false);
    await http().post(path(places[1].id)).set(as(saver)).expect(200);
    expect(await detail()).toBe(true);
  });

  it('returns false for a custom pin on a post', async () => {
    const trip = await prisma.trip.create({
      data: {
        ownerId: saver.id,
        title: 'Pin trip',
        destination: 'Lisbon',
        startDate: new Date('2026-11-01'),
        endDate: new Date('2026-11-03'),
      },
    });
    try {
      const post = await prisma.post.create({
        data: {
          tripId: trip.id,
          locationId: custom.id,
          visitedOn: new Date('2026-11-02'),
        },
      });
      const response = await http()
        .get(`/api/posts/${post.id}`)
        .set(as(saver))
        .expect(200);
      expect((response.body as PostResponse).location?.savedByMe).toBe(false);
    } finally {
      await prisma.trip.delete({ where: { id: trip.id } });
      // Deleting the post also deletes its custom pin.
      custom = await prisma.location.create({
        data: {
          provider: 'custom',
          providerPlaceId: randomUUID(),
          name: 'Dropped pin',
          latitude: 38.7,
          longitude: -9.2,
          createdBy: saver.id,
        },
      });
    }
  });

  async function bucketTrip() {
    return prisma.trip.create({
      data: {
        ownerId: other.id,
        title: 'Bucket edge case',
        destination: 'Lisbon',
        locationId: places[0].id,
        startDate: new Date('2026-11-01'),
        endDate: new Date('2026-11-03'),
        status: 'published',
        publishedAt: new Date(),
        bucketItems: {
          create: { locationId: places[0].id, addedById: other.id },
        },
      },
    });
  }
  async function tripSavedFlag(tripId: string) {
    const response = await http()
      .get(`/api/trips/${tripId}`)
      .set(as(saver))
      .expect(200);
    return (response.body as TripResponse).location?.savedByMe;
  }

  it('does not count a pending invitation as Bucket membership', async () => {
    const trip = await bucketTrip();
    try {
      await prisma.tripInvite.create({
        data: {
          tripId: trip.id,
          inviterId: other.id,
          inviteeId: saver.id,
        },
      });
      expect(await tripSavedFlag(trip.id)).toBe(false);
      await prisma.tripMember.create({
        data: { tripId: trip.id, userId: saver.id },
      });
      expect(await tripSavedFlag(trip.id)).toBe(true);
    } finally {
      await prisma.trip.delete({ where: { id: trip.id } });
    }
  });

  it('stays saved until the place is removed from every joined Bucket', async () => {
    const first = await bucketTrip();
    const second = await bucketTrip();
    try {
      await prisma.tripMember.createMany({
        data: [first, second].map((trip) => ({
          tripId: trip.id,
          userId: saver.id,
        })),
      });
      expect(await tripSavedFlag(first.id)).toBe(true);
      await prisma.tripBucketItem.deleteMany({ where: { tripId: first.id } });
      expect(await tripSavedFlag(first.id)).toBe(true);
      await prisma.tripBucketItem.deleteMany({ where: { tripId: second.id } });
      expect(await tripSavedFlag(first.id)).toBe(false);
    } finally {
      await prisma.trip.deleteMany({
        where: { id: { in: [first.id, second.id] } },
      });
    }
  });

  it('counts a Bucket place added by a different member, without a personal save', async () => {
    const trip = await bucketTrip();
    try {
      await prisma.tripMember.create({
        data: { tripId: trip.id, userId: saver.id },
      });
      expect(await tripSavedFlag(trip.id)).toBe(true);
      await list().expect(200, { items: [], nextCursor: null });
      expect(
        await prisma.placeSave.count({ where: { userId: saver.id } }),
      ).toBe(0);
    } finally {
      await prisma.trip.delete({ where: { id: trip.id } });
    }
  });

  it('restores an undone save once with a new timestamp', async () => {
    const originalTime = new Date('2020-01-01');
    await prisma.placeSave.create({
      data: {
        userId: saver.id,
        locationId: places[0].id,
        createdAt: originalTime,
      },
    });
    await http().delete(path(places[0].id)).set(as(saver)).expect(200);
    await list().expect(200, { items: [], nextCursor: null });
    await http()
      .post(path(places[0].id))
      .set(as(saver))
      .expect(200, { saved: true });
    const restored = page((await list().expect(200)).body);
    expect(restored.items).toHaveLength(1);
    expect(restored.items[0].location.id).toBe(places[0].id);
    expect(new Date(restored.items[0].savedAt).getTime()).toBeGreaterThan(
      originalTime.getTime(),
    );
    await http().post(path(places[0].id)).set(as(saver)).expect(200);
    expect(page((await list().expect(200)).body).items).toEqual(restored.items);
  });

  it('continues an existing cursor without repeats when a newer save is inserted', async () => {
    await prisma.placeSave.createMany({
      data: places.slice(0, 3).map((place, i) => ({
        userId: saver.id,
        locationId: place.id,
        createdAt: new Date(Date.UTC(2020, 0, i + 1)),
      })),
    });
    const first = page((await list(saver, { limit: 1 }).expect(200)).body);
    expect(first.nextCursor).not.toBeNull();
    await http().post(path(places[3].id)).set(as(saver)).expect(200);
    const rest = page(
      (await list(saver, { cursor: first.nextCursor!, limit: 50 }).expect(200))
        .body,
    );
    const ids = [...first.items, ...rest.items].map((item) => item.location.id);
    expect(ids).toEqual([places[2].id, places[1].id, places[0].id]);
    expect(new Set(ids).size).toBe(ids.length);
    expect(rest.nextCursor).toBeNull();
    const refreshed = page((await list().expect(200)).body);
    expect(refreshed.items[0].location.id).toBe(places[3].id);
  });

  it('keeps saved, unsaved and custom locations distinct in one post page', async () => {
    const trip = await prisma.trip.create({
      data: {
        ownerId: saver.id,
        title: 'Mixed locations',
        destination: 'Lisbon',
        startDate: new Date('2026-11-01'),
        endDate: new Date('2026-11-03'),
      },
    });
    try {
      await prisma.post.createMany({
        data: [places[0], places[1], custom].map((location) => ({
          tripId: trip.id,
          locationId: location.id,
          visitedOn: new Date('2026-11-02'),
        })),
      });
      await http().post(path(places[0].id)).set(as(saver)).expect(200);
      const response = await http()
        .get(`/api/trips/${trip.id}/posts`)
        .set(as(saver))
        .expect(200);
      const items = (response.body as PaginatedResponse<PostResponse>).items;
      expect(items).toHaveLength(3);
      const flags = Object.fromEntries(
        items.map((item) => [item.location!.id, item.location!.savedByMe]),
      );
      expect(flags).toEqual({
        [places[0].id]: true,
        [places[1].id]: false,
        [custom.id]: false,
      });
    } finally {
      await prisma.trip.delete({ where: { id: trip.id } });
      custom = await prisma.location.create({
        data: {
          provider: 'custom',
          providerPlaceId: randomUUID(),
          name: 'Dropped pin',
          latitude: 38.7,
          longitude: -9.2,
          createdBy: saver.id,
        },
      });
    }
  });

  it('requires authentication for all three endpoints', async () => {
    await http().post(path(places[0].id)).expect(401);
    await http().delete(path(places[0].id)).expect(401);
    await http().get('/api/me/saved/places').expect(401);
  });
  it('saves repeated and concurrent requests once, without exposing a count', async () => {
    await Promise.all(
      Array.from({ length: 3 }, () =>
        http()
          .post(path(places[0].id))
          .set(as(saver))
          .expect(200, { saved: true }),
      ),
    );
    expect(
      await prisma.placeSave.count({
        where: { userId: saver.id, locationId: places[0].id },
      }),
    ).toBe(1);
    const before = page((await list().expect(200)).body).items[0];
    await http()
      .post(path(places[0].id))
      .set(as(saver))
      .expect(200, { saved: true });
    const after = page((await list().expect(200)).body).items[0];
    expect(after.savedAt).toBe(before.savedAt);
    expect(after.location).toMatchObject({
      id: places[0].id,
      latitude: 38.7,
      longitude: -9.2,
    });
    expect(after).not.toHaveProperty('saveCount');
    expect(after.location).not.toHaveProperty('createdBy');
  });
  it('unsaves repeatedly, including a location never saved', async () => {
    await http()
      .delete(path(places[0].id))
      .set(as(saver))
      .expect(200, { saved: false });
    await http().post(path(places[0].id)).set(as(saver)).expect(200);
    for (let i = 0; i < 2; i++)
      await http()
        .delete(path(places[0].id))
        .set(as(saver))
        .expect(200, { saved: false });
    await list().expect(200, { items: [], nextCursor: null });
  });
  it('keeps saves private and cannot remove another user’s save', async () => {
    await http().post(path(places[0].id)).set(as(saver)).expect(200);
    await list(other).expect(200, { items: [], nextCursor: null });
    await http()
      .delete(path(places[0].id))
      .set(as(other))
      .expect(200, { saved: false });
    expect(
      page((await list().expect(200)).body).items.map(
        (item) => item.location.id,
      ),
    ).toEqual([places[0].id]);
    await list(other, { userId: saver.id }).expect(400);
    await http()
      .get(`/api/users/${saver.id}/saved/places`)
      .set(as(other))
      .expect(404);
  });
  it('rejects unknown locations, invalid UUIDs and custom pins', async () => {
    for (const method of ['post', 'delete'] as const) {
      await http()[method](path(randomUUID())).set(as(saver)).expect(404);
      await http()[method](path('not-a-uuid')).set(as(saver)).expect(400);
      const response = await http()
        [method](path(custom.id))
        .set(as(saver))
        .expect(400);
      expect(response.body).toMatchObject({ error: 'custom_location' });
    }
    expect(
      await prisma.placeSave.count({ where: { locationId: custom.id } }),
    ).toBe(0);
  });
  it('orders by newest save and breaks equal timestamps by location ID, without repeats', async () => {
    const tied = new Date('2026-11-29T10:00:00.000Z');
    const newest = new Date('2026-11-29T11:00:00.000Z');
    await prisma.placeSave.createMany({
      data: places.map((place, i) => ({
        userId: saver.id,
        locationId: place.id,
        createdAt: i === 3 ? newest : tied,
      })),
    });
    const expected = [
      places[3].id,
      ...places
        .slice(0, 3)
        .map((place) => place.id)
        .sort()
        .reverse(),
    ];
    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const response = await list(saver, {
        limit: 1,
        ...(cursor ? { cursor } : {}),
      }).expect(200);
      const result = page(response.body);
      seen.push(...result.items.map((item) => item.location.id));
      cursor = result.nextCursor;
      expect(seen.length).toBeLessThanOrEqual(places.length);
    } while (cursor);
    expect(seen).toEqual(expected);
    expect(new Set(seen).size).toBe(seen.length);
  });
  it('keeps paging after the cursor save was removed and rejects another user’s cursor', async () => {
    await prisma.placeSave.createMany({
      data: places.map((place) => ({
        userId: saver.id,
        locationId: place.id,
        createdAt: new Date('2026-11-29'),
      })),
    });
    const first = page((await list(saver, { limit: 1 }).expect(200)).body);
    expect(first.nextCursor).not.toBeNull();
    await list(other, { cursor: first.nextCursor! }).expect(400);
    await http()
      .delete(path(first.items[0].location.id))
      .set(as(saver))
      .expect(200);
    const rest = page(
      (await list(saver, { cursor: first.nextCursor!, limit: 50 }).expect(200))
        .body,
    );
    expect(rest.items).toHaveLength(3);
    expect(
      rest.items.some(
        (item) => item.location.id === first.items[0].location.id,
      ),
    ).toBe(false);
  });
  it('rejects malformed or cross-list cursors and invalid page sizes', async () => {
    const invalid: Record<string, string | number>[] = [
      { cursor: 'bad!' },
      { limit: 0 },
      { limit: 51 },
      { limit: 'abc' },
    ];
    for (const query of invalid) await list(saver, query).expect(400);
    const cursor = Buffer.from(
      JSON.stringify({
        list: `saved-posts:${saver.id}`,
        key: [new Date().toISOString(), places[0].id],
      }),
    ).toString('base64url');
    await list(saver, { cursor }).expect(400);
  });
  it('keeps saves across application reconnects with the same authenticated account', async () => {
    await http().post(path(places[0].id)).set(as(saver)).expect(200);
    await app.close();
    ({ app, prisma } = await createTestApp());
    const result = page((await list().expect(200)).body);
    expect(result.items.map((item) => item.location.id)).toEqual([
      places[0].id,
    ]);
  });
});

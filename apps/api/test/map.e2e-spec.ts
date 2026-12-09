import { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { App } from 'supertest/types';
import type {
  LocationDetailResponse,
  LocationPeopleResponse,
  LocationPhotosResponse,
  MapPinsResponse,
  MapPlacePin,
  PaginatedResponse,
  PostResponse,
  TripResponse,
} from 'shared-types';
import { Location, Trip, User } from '../src/generated/prisma/client';
import { PrismaService } from '../src/prisma/prisma.service';
import { refreshLocationRatings } from '../src/locations/location-ratings';
import { createTestApp, createTestUser } from './utils/test-app';

// MAP-2 (#46). Everything is placed in empty ocean so the seed data and other
// test files never show up in these viewports.
describe('Map (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let me: User;
  let friend: User;
  let other: User;
  const locationIds: string[] = [];

  // South Pacific, nowhere near land
  const box = { north: -44, south: -46, east: -138, west: -141 };

  let friendTrip: Trip;
  let friendDraft: Trip;
  let otherTrip: Trip;
  let myDraft: Trip;

  let shared: Location; // posts by friend (4 stars) and other (2 stars)
  let draftOnly: Location; // only a post in friend's draft
  let cove: Location; // friend's dropped pin
  let myPin: Location; // my dropped pin, in my draft
  let cafe: Location; // food, by other

  const as = (user: User) => ({ 'x-test-user': user.id });
  const http = () => request(app.getHttpServer());

  function trip(owner: User, status: 'draft' | 'published') {
    return prisma.trip.create({
      data: {
        ownerId: owner.id,
        title: `Map test ${randomUUID().slice(0, 8)}`,
        destination: 'Somewhere at sea',
        startDate: new Date('2026-06-01'),
        endDate: new Date('2026-06-30'),
        status,
        publishedAt: status === 'published' ? new Date() : null,
      },
    });
  }

  async function place(
    latitude: number,
    longitude: number,
    extra: Partial<Location> = {},
  ) {
    const row = await prisma.location.create({
      data: {
        provider: 'geoapify',
        providerPlaceId: `test-map-${randomUUID()}`,
        name: 'Test place',
        latitude,
        longitude,
        ...extra,
      },
    });
    locationIds.push(row.id);
    return row;
  }

  function post(
    t: Trip,
    location: Pick<Location, 'id'> | null,
    rating: number | null = null,
    extra: { customLocationName?: string; createdAt?: Date } = {},
  ) {
    return prisma.post.create({
      data: {
        tripId: t.id,
        visitedOn: new Date('2026-06-02'),
        locationId: location?.id ?? null,
        rating,
        ...extra,
        media: {
          create: [
            {
              s3Key: `users/${t.ownerId}/posts/${randomUUID()}.jpg`,
              mediaType: 'image',
              position: 0,
            },
          ],
        },
      },
    });
  }

  async function pins(
    user: User,
    bounds: typeof box,
    params: Record<string, string> = {},
  ) {
    const res = await http()
      .get('/api/map/pins')
      .query({ ...bounds, ...params })
      .set(as(user))
      .expect(200);
    return res.body as MapPinsResponse;
  }

  const placeIds = (res: MapPinsResponse) =>
    res.pins
      .filter((p): p is MapPlacePin => p.kind === 'place')
      .map((p) => p.location.id)
      .sort();
  const pinFor = (res: MapPinsResponse, id: string) =>
    res.pins.find(
      (p): p is MapPlacePin => p.kind === 'place' && p.location.id === id,
    );

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    [me, friend, other] = await Promise.all([
      createTestUser(prisma, 'mapper'),
      createTestUser(prisma, 'friend'),
      createTestUser(prisma, 'other'),
    ]);
    await prisma.follow.create({
      data: { followerId: me.id, followingId: friend.id },
    });
    [friendTrip, friendDraft, otherTrip, myDraft] = await Promise.all([
      trip(friend, 'published'),
      trip(friend, 'draft'),
      trip(other, 'published'),
      trip(me, 'draft'),
    ]);

    // An OSM ID, the shape a Geoapify row stores, so lookup asks for a
    // 'geoapify' row (a Google-shaped ID looks for a 'google' one)
    shared = await place(-45, -140, {
      name: 'Shared place',
      providerPlaceId: `n${Date.now()}${Math.floor(Math.random() * 1000)}`,
    });
    draftOnly = await place(-45.1, -140.1, { name: 'Draft only' });
    cove = await place(-45.2, -140.2, {
      provider: 'custom',
      name: 'Hidden cove',
      createdBy: friend.id,
    });
    myPin = await place(-45.3, -140.3, {
      provider: 'custom',
      name: 'My secret spot',
      createdBy: me.id,
    });
    cafe = await place(-45.4, -140.4, { name: 'Cafe', category: 'food' });

    await post(friendTrip, shared, 4, {
      createdAt: new Date('2026-06-02T10:00:00Z'),
    });
    await post(otherTrip, shared, 2, {
      createdAt: new Date('2026-06-03T10:00:00Z'),
    });
    await post(friendDraft, draftOnly, 5);
    await post(friendTrip, cove, 5);
    await post(myDraft, myPin);
    await post(otherTrip, cafe, 3);
    // No coordinates, so never on the map
    await post(friendTrip, null, null, { customLocationName: 'Tia Rosa' });
    await post(friendTrip, null);
    await refreshLocationRatings(prisma, locationIds);
  });

  afterAll(async () => {
    await prisma.user.deleteMany({
      where: { id: { in: [me.id, friend.id, other.id] } },
    });
    await prisma.location.deleteMany({ where: { id: { in: locationIds } } });
    await app.close();
  });

  describe('GET /api/map/pins', () => {
    it('shows places with published posts, with counts and ratings', async () => {
      const res = await pins(me, box);
      expect(res.clustered).toBe(false);
      expect(placeIds(res)).toEqual([shared.id, cove.id, cafe.id].sort());
      expect(pinFor(res, shared.id)).toMatchObject({
        postCount: 2,
        rating: { average: 3, count: 2 },
        location: { name: 'Shared place', rating: { average: 3, count: 2 } },
      });
      // Custom-name-only and no-location posts aren't counted anywhere
      expect(res.totals).toEqual({ locationCount: 3, postCount: 4 });
    });

    it('labels a dropped pin with its typed name', async () => {
      const res = await pins(other, box);
      expect(pinFor(res, cove.id)?.location).toMatchObject({
        provider: 'custom',
        name: 'Hidden cove',
      });
    });

    it('never shows a post in a draft, even to its owner on the everyone map', async () => {
      for (const user of [me, friend, other]) {
        const ids = placeIds(await pins(user, box));
        expect(ids).not.toContain(draftOnly.id);
        expect(ids).not.toContain(myPin.id);
      }
    });

    it('rates friends places from only the posts of people you follow', async () => {
      const res = await pins(me, box, { audience: 'friends' });
      expect(placeIds(res)).toEqual([shared.id, cove.id].sort());
      expect(pinFor(res, shared.id)).toMatchObject({
        postCount: 1,
        rating: { average: 4, count: 1 },
        // The place's own rating is still everyone's
        location: { rating: { average: 3, count: 2 } },
      });
    });

    it('filters by category', async () => {
      const res = await pins(me, box, { category: 'food' });
      expect(placeIds(res)).toEqual([cafe.id]);
    });

    it('shows your own drafts on your own map, and nobody else sees them', async () => {
      expect(placeIds(await pins(me, box, { userId: me.id }))).toEqual([
        myPin.id,
      ]);
      expect(placeIds(await pins(me, box, { audience: 'me' }))).toEqual([
        myPin.id,
      ]);
      expect(placeIds(await pins(other, box, { userId: me.id }))).toEqual([]);
      // friend's map, as seen by me: no draftOnly
      expect(placeIds(await pins(me, box, { userId: friend.id }))).toEqual(
        [shared.id, cove.id].sort(),
      );
      // ...and as seen by friend, with their draft
      expect(
        placeIds(await pins(friend, box, { userId: friend.id })),
      ).toContain(draftOnly.id);
    });

    it('returns places on both sides of the antimeridian', async () => {
      const t = await trip(other, 'published');
      const east = await place(-15, 179.5);
      const west = await place(-15, -179.5);
      await post(t, east);
      await post(t, west);
      const res = await pins(me, {
        north: -14,
        south: -16,
        east: -179,
        west: 179,
      });
      expect(placeIds(res)).toEqual([east.id, west.id].sort());
    });

    it('clusters once there are more places than the cap, and never returns more than 300 pins', async () => {
      const t = await trip(other, 'published');
      // 360 places in a 0.36 x 0.36 degree square of the Southern Ocean
      const rows = Array.from({ length: 360 }, (_, i) => ({
        id: randomUUID(),
        provider: 'geoapify',
        providerPlaceId: `test-map-${randomUUID()}`,
        name: `Crowded ${i}`,
        latitude: -55 - Math.floor(i / 19) * 0.019,
        longitude: -120 - (i % 19) * 0.019,
      }));
      await prisma.location.createMany({ data: rows });
      locationIds.push(...rows.map((r) => r.id));
      await prisma.post.createMany({
        data: rows.map((r) => ({
          tripId: t.id,
          visitedOn: new Date('2026-06-02'),
          locationId: r.id,
          rating: 4,
        })),
      });

      const crowded = {
        north: -54.9,
        south: -55.5,
        east: -119.9,
        west: -120.5,
      };
      const zoomedOut = await pins(me, crowded);
      expect(zoomedOut.clustered).toBe(true);
      expect(zoomedOut.pins.length).toBeLessThanOrEqual(300);
      expect(zoomedOut.totals).toEqual({ locationCount: 360, postCount: 360 });
      const counted = zoomedOut.pins.reduce(
        (sum, p) => sum + (p.kind === 'cluster' ? p.locationCount : 1),
        0,
      );
      expect(counted).toBe(360);
      const cluster = zoomedOut.pins.find((p) => p.kind === 'cluster');
      expect(cluster).toMatchObject({ rating: { average: 4 } });

      // Zoomed in on one corner: few enough for place pins
      const zoomedIn = await pins(me, {
        north: -54.99,
        south: -55.05,
        east: -119.99,
        west: -120.05,
      });
      expect(zoomedIn.clustered).toBe(false);
      expect(zoomedIn.pins.every((p) => p.kind === 'place')).toBe(true);
      expect(zoomedIn.pins.length).toBeGreaterThan(0);
    });

    it('rejects bad viewports', async () => {
      await http()
        .get('/api/map/pins')
        .query({ ...box, north: -47 })
        .set(as(me))
        .expect(400);
      await http()
        .get('/api/map/pins')
        .query({ north: 1, south: 0, east: 1 })
        .set(as(me))
        .expect(400);
      await http()
        .get('/api/map/pins')
        .query({ ...box, audience: 'nobody' })
        .set(as(me))
        .expect(400);
    });
  });

  describe('location pages', () => {
    const get = <T>(user: User, path: string, query = {}) =>
      http()
        .get(path)
        .query(query)
        .set(as(user))
        .expect(200)
        .then((res) => res.body as T);

    it('shows a place with its rating and post count', async () => {
      const detail = await get<LocationDetailResponse>(
        me,
        `/api/locations/${shared.id}`,
      );
      expect(detail).toMatchObject({
        name: 'Shared place',
        postCount: 2,
        rating: { average: 3, count: 2 },
      });
      const friends = await get<LocationDetailResponse>(
        me,
        `/api/locations/${shared.id}`,
        { audience: 'friends' },
      );
      expect(friends).toMatchObject({
        postCount: 1,
        rating: { average: 4, count: 1 },
      });
    });

    it("accepts the pin's category filter and ignores it", async () => {
      // The app sends the tapped pin's filters as they are. Shared place has
      // no category, so applying it would hide every post.
      const detail = await get<LocationDetailResponse>(
        me,
        `/api/locations/${shared.id}`,
        { category: 'food' },
      );
      expect(detail).toMatchObject({ postCount: 2 });
      const posts = await get<PaginatedResponse<PostResponse>>(
        me,
        `/api/locations/${shared.id}/posts`,
        { category: 'food' },
      );
      expect(posts.items).toHaveLength(2);
      const trips = await get<PaginatedResponse<TripResponse>>(
        me,
        `/api/locations/${shared.id}/trips`,
        { category: 'food' },
      );
      expect(trips.items).toHaveLength(2);
      // Still validated like on the pins
      await http()
        .get(`/api/locations/${shared.id}`)
        .query({ category: 'bars' })
        .set(as(me))
        .expect(400);
    });

    it('lists its posts and trips newest first, across pages', async () => {
      const first = await get<PaginatedResponse<PostResponse>>(
        me,
        `/api/locations/${shared.id}/posts`,
        { limit: 1 },
      );
      expect(first.items).toHaveLength(1);
      const second = await get<PaginatedResponse<PostResponse>>(
        me,
        `/api/locations/${shared.id}/posts`,
        { limit: 1, cursor: first.nextCursor },
      );
      expect([...first.items, ...second.items].map((p) => p.tripId)).toEqual([
        otherTrip.id,
        friendTrip.id,
      ]);
      expect(second.nextCursor).toBeNull();

      const trips = await get<PaginatedResponse<TripResponse>>(
        me,
        `/api/locations/${shared.id}/trips`,
      );
      expect(trips.items.map((t) => t.id).sort()).toEqual(
        [otherTrip.id, friendTrip.id].sort(),
      );

      // A cursor from one filter isn't accepted on another
      await http()
        .get(`/api/locations/${shared.id}/posts`)
        .query({ limit: 1, cursor: first.nextCursor, audience: 'friends' })
        .set(as(me))
        .expect(400);
    });

    it('never includes a post in a draft', async () => {
      const detail = await get<LocationDetailResponse>(
        friend,
        `/api/locations/${draftOnly.id}`,
      );
      expect(detail.postCount).toBe(0);
      for (const list of ['posts', 'trips']) {
        const page = await get<PaginatedResponse<unknown>>(
          other,
          `/api/locations/${draftOnly.id}/${list}`,
        );
        expect(page.items).toEqual([]);
      }
      // Except on the owner's own map
      const own = await get<LocationDetailResponse>(
        friend,
        `/api/locations/${draftOnly.id}`,
        { userId: friend.id },
      );
      expect(own.postCount).toBe(1);
    });

    it("is a 404 for a dropped pin whose only post you can't see", async () => {
      for (const path of ['', '/posts', '/trips']) {
        await http()
          .get(`/api/locations/${myPin.id}${path}`)
          .set(as(other))
          .expect(404);
      }
      await get(me, `/api/locations/${myPin.id}`, { userId: me.id });
      await http()
        .get(`/api/locations/${randomUUID()}`)
        .set(as(me))
        .expect(404);
    });

    it('a pin page only ever has its one post', async () => {
      const page = await get<PaginatedResponse<PostResponse>>(
        me,
        `/api/locations/${cove.id}/posts`,
      );
      expect(page.items).toHaveLength(1);
    });
  });

  // MAP-3 (#47): the place sheet's most-saved photos and people
  describe('location photos and people', () => {
    let popular: Location;
    let friendFive: string; // friend, 5 stars, 1 save
    let friendFour: string; // friend, 4 stars, no saves
    let otherThree: string; // other, 3 stars, 2 saves

    const get = <T>(user: User, path: string, query = {}) =>
      http()
        .get(path)
        .query(query)
        .set(as(user))
        .expect(200)
        .then((res) => res.body as T);

    beforeAll(async () => {
      // Outside `box`, so the pins tests above don't see it
      popular = await place(-47.5, -142, { name: 'Popular place' });
      friendFive = (
        await post(friendTrip, popular, 5, {
          createdAt: new Date('2026-06-02T10:00:00Z'),
        })
      ).id;
      friendFour = (
        await post(friendTrip, popular, 4, {
          createdAt: new Date('2026-06-04T10:00:00Z'),
        })
      ).id;
      otherThree = (await post(otherTrip, popular, 3)).id;
      // A draft's post never counts, however many saves it has
      const draft = await post(friendDraft, popular, 1);
      await prisma.postSave.createMany({
        data: [
          { userId: me.id, postId: otherThree },
          { userId: friend.id, postId: otherThree },
          { userId: me.id, postId: friendFive },
          { userId: me.id, postId: draft.id },
          { userId: other.id, postId: draft.id },
          { userId: friend.id, postId: draft.id },
        ],
      });
    });

    it('lists the most-saved posts first, then the newest', async () => {
      const photos = await get<LocationPhotosResponse>(
        me,
        `/api/locations/${popular.id}/photos`,
      );
      expect(photos.items.map((p) => p.id)).toEqual([
        otherThree,
        friendFive,
        friendFour,
      ]);
      expect(photos.items.map((p) => p.saveCount)).toEqual([2, 1, 0]);
      expect(photos.items[0].media).toHaveLength(1);

      const friends = await get<LocationPhotosResponse>(
        me,
        `/api/locations/${popular.id}/photos`,
        { audience: 'friends' },
      );
      expect(friends.items.map((p) => p.id)).toEqual([friendFive, friendFour]);
    });

    it("counts each person's saves and reviews here, sorted either way", async () => {
      const bySaves = await get<LocationPeopleResponse>(
        me,
        `/api/locations/${popular.id}/people`,
      );
      expect(
        bySaves.items.map(({ user, ...counts }) => ({
          id: user.id,
          ...counts,
        })),
      ).toEqual([
        {
          id: other.id,
          saveCount: 2,
          reviewCount: 1,
          postCount: 1,
          trip: { id: otherTrip.id, title: otherTrip.title },
        },
        {
          id: friend.id,
          saveCount: 1,
          reviewCount: 2,
          postCount: 2,
          trip: { id: friendTrip.id, title: friendTrip.title },
        },
      ]);

      const byReviews = await get<LocationPeopleResponse>(
        me,
        `/api/locations/${popular.id}/people`,
        { sort: 'reviews' },
      );
      expect(byReviews.items.map((p) => p.user.id)).toEqual([
        friend.id,
        other.id,
      ]);

      const friends = await get<LocationPeopleResponse>(
        me,
        `/api/locations/${popular.id}/people`,
        { audience: 'friends', category: 'food' },
      );
      expect(friends.items.map((p) => p.user.id)).toEqual([friend.id]);

      await http()
        .get(`/api/locations/${popular.id}/people`)
        .query({ sort: 'likes' })
        .set(as(me))
        .expect(400);
    });

    it('has the same 404s as the other location pages', async () => {
      for (const path of ['photos', 'people']) {
        await http()
          .get(`/api/locations/${myPin.id}/${path}`)
          .set(as(other))
          .expect(404);
        await http()
          .get(`/api/locations/${randomUUID()}/${path}`)
          .set(as(me))
          .expect(404);
      }
      const empty = await get<LocationPhotosResponse>(
        other,
        `/api/locations/${draftOnly.id}/photos`,
      );
      expect(empty.items).toEqual([]);
    });
  });

  describe('GET /api/locations/lookup', () => {
    it('finds a place from search someone has tagged', async () => {
      const found = await http()
        .get('/api/locations/lookup')
        .query({ placeId: shared.providerPlaceId })
        .set(as(me))
        .expect(200);
      expect(found.body as LocationDetailResponse).toMatchObject({
        id: shared.id,
        postCount: 2,
      });
    });

    it('finds a Google place by its place ID (LOC-6)', async () => {
      // LOC-7: a Google row stores no name, only its point and fetch time
      const google = await place(-45.1, -140.1, {
        provider: 'google',
        providerPlaceId: `ChIJ_map_${randomUUID()}`,
        name: null,
        coordinatesFetchedAt: new Date(),
      });
      const found = await http()
        .get('/api/locations/lookup')
        .query({ placeId: google.providerPlaceId })
        .set(as(me))
        .expect(200);
      // LOC-8: the stored row has no name; the response's comes from Google
      expect(found.body as LocationDetailResponse).toMatchObject({
        id: google.id,
        name: `Place ${google.providerPlaceId}`,
        area: 'Harvard Square',
      });
    });

    it("is a 404 for a place nobody has tagged, and doesn't create it", async () => {
      const placeId = `test-map-untagged-${randomUUID()}`;
      await http()
        .get('/api/locations/lookup')
        .query({ placeId })
        .set(as(me))
        .expect(404);
      expect(
        await prisma.location.count({ where: { providerPlaceId: placeId } }),
      ).toBe(0);
    });

    it("doesn't find a dropped pin by its id", async () => {
      await http()
        .get('/api/locations/lookup')
        .query({ placeId: cove.providerPlaceId })
        .set(as(me))
        .expect(404);
    });
  });
});

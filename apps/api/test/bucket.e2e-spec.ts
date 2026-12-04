import { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { App } from 'supertest/types';
import type {
  BucketItemResponse,
  PaginatedResponse,
  PlaceSavedInResponse,
  ResolveLocationResponse,
} from 'shared-types';
import { Location, Trip, User } from '../src/generated/prisma/client';
import { PrismaService } from '../src/prisma/prisma.service';
import { MAX_BUCKET_PLACES } from '../src/trips/trip-rules';
import { createTestApp, createTestUser } from './utils/test-app';

// #136 BUCKET-1: a trip's bucket is members only, before and after
// publishing. Joining is the invites flow, so these tests write trip_members
// rows directly.
describe('Trip buckets (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let owner: User;
  let collab: User;
  let leaver: User;
  let stranger: User;
  let trip: Trip;
  let strangersTrip: Trip;
  const places: Location[] = [];
  let pin: Location;
  const locationIds: string[] = [];

  const as = (user: User) => ({ 'x-test-user': user.id });
  const http = () => request(app.getHttpServer());
  const bucketPath = (tripId = trip.id) => `/api/trips/${tripId}/bucket`;
  const itemPath = (id: string) => `/api/bucket-items/${id}`;
  const item = (body: unknown) => body as BucketItemResponse;
  const page = (body: unknown) => body as PaginatedResponse<BucketItemResponse>;

  async function createTrip(
    ownerId: string,
    status: 'draft' | 'published' = 'draft',
    startDate = '2026-09-12',
  ) {
    return prisma.trip.create({
      data: {
        ownerId,
        title: `Bucket trip ${randomUUID().slice(0, 8)}`,
        destination: 'Lisbon, Portugal',
        startDate: new Date(startDate),
        endDate: new Date(startDate),
        status,
        publishedAt: status === 'published' ? new Date() : null,
      },
    });
  }

  async function createPlace(name: string, provider = 'geoapify') {
    const location = await prisma.location.create({
      data: {
        provider,
        providerPlaceId: randomUUID(),
        name,
        latitude: 38.7,
        longitude: -9.2,
        city: 'Lisbon',
        area: provider === 'custom' ? null : 'Belém',
        countryCode: 'PT',
        createdBy: provider === 'custom' ? owner.id : null,
      },
    });
    locationIds.push(location.id);
    return location;
  }

  const join = (tripId: string, user: User) =>
    prisma.tripMember.create({ data: { tripId, userId: user.id } });

  const add = (user: User, locationId: string, note?: string | null) =>
    http().post(bucketPath()).set(as(user)).send({ locationId, note });

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    [owner, collab, leaver, stranger] = await Promise.all([
      createTestUser(prisma, 'bucket_owner'),
      createTestUser(prisma, 'bucket_collab'),
      createTestUser(prisma, 'bucket_leaver'),
      createTestUser(prisma, 'bucket_stranger'),
    ]);
    trip = await createTrip(owner.id);
    strangersTrip = await createTrip(stranger.id);
    await join(trip.id, collab);
    await join(trip.id, leaver);
    for (const name of ['Torre de Belém', 'Jerónimos', 'LX Factory', 'MAAT']) {
      places.push(await createPlace(name));
    }
    pin = await createPlace('Our picnic spot', 'custom');
  });

  afterAll(async () => {
    // Users cascade to their trips, memberships and bucket items
    await prisma.user.deleteMany({
      where: { id: { in: [owner, collab, leaver, stranger].map((u) => u.id) } },
    });
    await prisma.location.deleteMany({ where: { id: { in: locationIds } } });
    await app.close();
  });

  beforeEach(async () => {
    await prisma.tripBucketItem.deleteMany({
      where: { tripId: { in: [trip.id, strangersTrip.id] } },
    });
    await prisma.trip.update({
      where: { id: trip.id },
      data: { status: 'draft', publishedAt: null },
    });
  });

  describe('adding places', () => {
    it('lets a collaborator add a place, with who added it and a trimmed note', async () => {
      const res = await add(collab, places[0].id, '  Go at sunset  ').expect(
        201,
      );
      expect(item(res.body)).toMatchObject({
        location: {
          id: places[0].id,
          name: 'Torre de Belém',
          area: 'Belém',
          savedByMe: true,
        },
        addedBy: { id: collab.id, username: collab.username },
        note: 'Go at sunset',
      });
    });

    it('stores an empty note as no note', async () => {
      const res = await add(owner, places[0].id, '   ').expect(201);
      expect(item(res.body).note).toBeNull();
    });

    it('returns the existing item for a place already in the bucket', async () => {
      const first = await add(owner, places[0].id, 'First').expect(201);
      const again = await add(collab, places[0].id, 'Second').expect(200);
      expect(item(again.body)).toMatchObject({
        id: item(first.body).id,
        addedBy: { id: owner.id },
        note: 'First',
      });
      expect(
        await prisma.tripBucketItem.count({ where: { tripId: trip.id } }),
      ).toBe(1);
    });

    it('keeps one item when two members add the same place at once', async () => {
      const results = await Promise.all([
        add(owner, places[1].id),
        add(collab, places[1].id),
        add(leaver, places[1].id),
      ]);
      expect(results.map((r) => r.status).sort()).toEqual([200, 200, 201]);
      expect(new Set(results.map((r) => item(r.body).id)).size).toBe(1);
      expect(
        await prisma.tripBucketItem.count({ where: { tripId: trip.id } }),
      ).toBe(1);
    });

    it('rejects a dropped pin with 400 custom_location', async () => {
      const res = await add(owner, pin.id).expect(400);
      expect((res.body as { error: string }).error).toBe('custom_location');
    });

    it('404s for a location that does not exist', async () => {
      await add(owner, randomUUID()).expect(404);
    });

    it('rejects a note over 280 characters', async () => {
      await add(owner, places[0].id, 'x'.repeat(281)).expect(400);
      await add(owner, places[0].id, '❤️'.repeat(140)).expect(201);
    });

    it('rejects a bad location ID', async () => {
      await add(owner, 'not-a-uuid').expect(400);
    });

    it('404s for a stranger and for an unknown trip', async () => {
      await add(stranger, places[0].id).expect(404);
      await http()
        .post(bucketPath(randomUUID()))
        .set(as(owner))
        .send({ locationId: places[0].id })
        .expect(404);
    });

    it(`409s bucket_full at ${MAX_BUCKET_PLACES} places, but still returns places already there`, async () => {
      const filler = await prisma.location.createManyAndReturn({
        data: Array.from({ length: MAX_BUCKET_PLACES }, (_, i) => ({
          provider: 'geoapify',
          providerPlaceId: randomUUID(),
          name: `Filler ${i}`,
          latitude: 38.7,
          longitude: -9.2,
        })),
        select: { id: true },
      });
      locationIds.push(...filler.map((l) => l.id));
      await prisma.tripBucketItem.createMany({
        data: filler.map((l) => ({
          tripId: trip.id,
          locationId: l.id,
          addedById: owner.id,
        })),
      });

      const res = await add(collab, places[0].id).expect(409);
      expect((res.body as { error: string }).error).toBe('bucket_full');
      await add(collab, filler[0].id).expect(200);
    });
  });

  describe('seeing the bucket', () => {
    it('shows members the bucket newest first, a page at a time', async () => {
      const added: string[] = [];
      for (const place of places) {
        added.push(item((await add(collab, place.id).expect(201)).body).id);
      }

      const first = await http()
        .get(bucketPath())
        .query({ limit: 3 })
        .set(as(owner))
        .expect(200);
      const second = await http()
        .get(bucketPath())
        .query({ limit: 3, cursor: page(first.body).nextCursor })
        .set(as(owner))
        .expect(200);

      expect(
        [...page(first.body).items, ...page(second.body).items].map(
          (i) => i.id,
        ),
      ).toEqual([...added].reverse());
      expect(page(second.body).nextCursor).toBeNull();
    });

    it("rejects another list's cursor", async () => {
      await add(owner, places[0].id).expect(201);
      await add(owner, places[1].id).expect(201);
      const first = await http()
        .get(bucketPath())
        .query({ limit: 1 })
        .set(as(owner))
        .expect(200);
      await http()
        .get(bucketPath(strangersTrip.id))
        .query({ cursor: page(first.body).nextCursor })
        .set(as(stranger))
        .expect(400);
    });

    it('lets the owner and collaborators see it', async () => {
      await add(owner, places[0].id).expect(201);
      for (const user of [owner, collab]) {
        const res = await http().get(bucketPath()).set(as(user)).expect(200);
        expect(page(res.body).items).toHaveLength(1);
      }
    });

    it('404s for a stranger and an unknown trip', async () => {
      await http().get(bucketPath()).set(as(stranger)).expect(404);
      await http().get(bucketPath(randomUUID())).set(as(owner)).expect(404);
    });

    it('stays private after the trip is published', async () => {
      await add(owner, places[0].id).expect(201);
      await prisma.trip.update({
        where: { id: trip.id },
        data: { status: 'published', publishedAt: new Date() },
      });

      await http().get(bucketPath()).set(as(stranger)).expect(404);
      await add(stranger, places[1].id).expect(404);
      const res = await http().get(bucketPath()).set(as(collab)).expect(200);
      expect(page(res.body).items).toHaveLength(1);
    });
  });

  describe('editing a note', () => {
    it('lets the person who added a place edit and clear its note', async () => {
      const id = item(
        (await add(collab, places[0].id, 'Old').expect(201)).body,
      ).id;

      const edited = await http()
        .patch(itemPath(id))
        .set(as(collab))
        .send({ note: ' New note ' })
        .expect(200);
      expect(item(edited.body).note).toBe('New note');

      for (const note of ['', null]) {
        const cleared = await http()
          .patch(itemPath(id))
          .set(as(collab))
          .send({ note })
          .expect(200);
        expect(item(cleared.body).note).toBeNull();
      }
    });

    it("doesn't let anyone else edit it, the owner included", async () => {
      const id = item(
        (await add(collab, places[0].id, 'Mine').expect(201)).body,
      ).id;
      await http()
        .patch(itemPath(id))
        .set(as(owner))
        .send({ note: 'Owner edit' })
        .expect(403);
      await http()
        .patch(itemPath(id))
        .set(as(leaver))
        .send({ note: 'Other edit' })
        .expect(403);
      await http()
        .patch(itemPath(id))
        .set(as(stranger))
        .send({ note: 'Stranger edit' })
        .expect(404);
      await http()
        .patch(itemPath(randomUUID()))
        .set(as(collab))
        .send({ note: 'x' })
        .expect(404);
      expect(
        (await prisma.tripBucketItem.findUniqueOrThrow({ where: { id } })).note,
      ).toBe('Mine');
    });

    it('requires a note field and caps it at 280 characters', async () => {
      const id = item((await add(collab, places[0].id).expect(201)).body).id;
      await http().patch(itemPath(id)).set(as(collab)).send({}).expect(400);
      await http()
        .patch(itemPath(id))
        .set(as(collab))
        .send({ note: 'x'.repeat(281) })
        .expect(400);
    });
  });

  describe('removing a place', () => {
    it("doesn't let a collaborator remove someone else's place, but the owner can", async () => {
      const ownersItem = item(
        (await add(owner, places[0].id).expect(201)).body,
      );
      const collabsItem = item(
        (await add(collab, places[1].id).expect(201)).body,
      );

      await http().delete(itemPath(ownersItem.id)).set(as(collab)).expect(403);
      await http().delete(itemPath(collabsItem.id)).set(as(owner)).expect(204);
      expect(
        await prisma.tripBucketItem.findMany({
          where: { tripId: trip.id },
          select: { id: true },
        }),
      ).toEqual([{ id: ownersItem.id }]);
    });

    it('lets a collaborator remove a place they added, and is a no-op once it is gone', async () => {
      const { id } = item((await add(collab, places[0].id).expect(201)).body);
      await http().delete(itemPath(id)).set(as(collab)).expect(204);
      await http().delete(itemPath(id)).set(as(collab)).expect(204);
      await http().delete(itemPath(randomUUID())).set(as(stranger)).expect(204);
    });

    it("404s for a stranger on an item that's there", async () => {
      const { id } = item((await add(owner, places[0].id).expect(201)).body);
      await http().delete(itemPath(id)).set(as(stranger)).expect(404);
      expect(await prisma.tripBucketItem.count({ where: { id } })).toBe(1);
    });
  });

  describe('a member who leaves', () => {
    it('loses access, and the places they added stay', async () => {
      const { id } = item(
        (await add(leaver, places[2].id, 'From the leaver').expect(201)).body,
      );
      await prisma.tripMember.delete({
        where: { tripId_userId: { tripId: trip.id, userId: leaver.id } },
      });

      try {
        await http().get(bucketPath()).set(as(leaver)).expect(404);
        await add(leaver, places[3].id).expect(404);
        await http()
          .patch(itemPath(id))
          .set(as(leaver))
          .send({ note: 'Still mine?' })
          .expect(404);
        await http().delete(itemPath(id)).set(as(leaver)).expect(404);

        const res = await http().get(bucketPath()).set(as(owner)).expect(200);
        expect(page(res.body).items).toEqual([
          expect.objectContaining({
            id,
            addedBy: expect.objectContaining({ id: leaver.id }) as unknown,
            note: 'From the leaver',
          }),
        ]);
      } finally {
        await join(trip.id, leaver);
      }
    });
  });

  describe('saved-in', () => {
    const savedIn = (user: User, locationId: string) =>
      http().get(`/api/locations/${locationId}/saved-in`).set(as(user));

    it('shows your save and every trip you own or joined, with inBucket', async () => {
      const ownTrip = await createTrip(collab.id, 'draft', '2026-12-20');
      try {
        await add(owner, places[0].id).expect(201);
        await prisma.tripBucketItem.create({
          data: {
            tripId: strangersTrip.id,
            locationId: places[0].id,
            addedById: stranger.id,
          },
        });
        await prisma.placeSave.create({
          data: { userId: collab.id, locationId: places[0].id },
        });

        const res = await savedIn(collab, places[0].id).expect(200);
        // The Planning list's order: newest start date first
        expect(res.body as PlaceSavedInResponse).toEqual({
          savedByMe: true,
          trips: [
            { id: ownTrip.id, title: ownTrip.title, inBucket: false },
            { id: trip.id, title: trip.title, inBucket: true },
          ],
        });

        const other = await savedIn(collab, places[1].id).expect(200);
        expect(other.body as PlaceSavedInResponse).toEqual({
          savedByMe: false,
          trips: [
            { id: ownTrip.id, title: ownTrip.title, inBucket: false },
            { id: trip.id, title: trip.title, inBucket: false },
          ],
        });
      } finally {
        await prisma.placeSave.deleteMany({ where: { userId: collab.id } });
        await prisma.trip.delete({ where: { id: ownTrip.id } });
      }
    });

    it('404s for a location that does not exist', async () => {
      await savedIn(owner, randomUUID()).expect(404);
      await savedIn(owner, 'not-a-uuid').expect(400);
    });
  });

  describe("a place's area", () => {
    it('comes from the provider when the place is resolved, and shows on the bucket', async () => {
      const osmId = `n${Date.now()}`;
      const resolved = await http()
        .post('/api/locations/resolve')
        .set(as(owner))
        .send({ kind: 'place', placeId: osmId })
        .expect(200);
      const location = (
        resolved.body as ResolveLocationResponse & {
          kind: 'place';
        }
      ).location;
      locationIds.push(location.id);
      // The test Geoapify feature has no suburb, so it's the street part of
      // "R. de Belém 84-92, 1300-085 Lisboa, Portugal"
      expect(location.area).toBe('R. de Belém 84-92');

      const res = await add(owner, location.id).expect(201);
      expect(item(res.body).location.area).toBe('R. de Belém 84-92');
    });
  });
});

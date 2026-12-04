import { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { App } from 'supertest/types';
import type {
  PaginatedResponse,
  PlanningTripResponse,
  PostResponse,
  TripMembersResponse,
  TripResponse,
} from 'shared-types';
import { Post, Trip, User } from '../src/generated/prisma/client';
import { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, createTestUser } from './utils/test-app';

// #133 COLLAB-2: collaborators can see the trips they're on, every write stays
// owner-only, and members can leave or be removed. Joining is the invites
// flow (#134 COLLAB-3), so these tests write trip_members rows directly.
describe('Trip members and roles (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let owner: User;
  let collab: User;
  let second: User;
  let stranger: User;
  let draft: Trip;
  let published: Trip;
  let draftPost: Post;
  let locationId: string;

  const as = (user: User) => ({ 'x-test-user': user.id });
  const http = () => request(app.getHttpServer());

  async function createTrip(
    status: 'draft' | 'published',
    startDate = '2026-09-12',
    endDate = '2026-09-16',
  ) {
    return prisma.trip.create({
      data: {
        ownerId: owner.id,
        title: `Shared trip ${randomUUID().slice(0, 8)}`,
        destination: 'Lisbon, Portugal',
        startDate: new Date(startDate),
        endDate: new Date(endDate),
        status,
        publishedAt: status === 'published' ? new Date() : null,
      },
    });
  }

  async function addPost(tripId: string) {
    return prisma.post.create({
      data: {
        tripId,
        visitedOn: new Date('2026-09-12'),
        customLocationName: 'Somewhere',
        media: {
          create: [
            {
              s3Key: `users/${owner.id}/posts/${randomUUID()}.jpg`,
              mediaType: 'image',
              position: 0,
            },
          ],
        },
      },
    });
  }

  function join(tripId: string, user: User, joinedAt = new Date()) {
    return prisma.tripMember.create({
      data: { tripId, userId: user.id, joinedAt },
    });
  }

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    [owner, collab, second, stranger] = await Promise.all([
      createTestUser(prisma, 'owner'),
      createTestUser(prisma, 'collab'),
      createTestUser(prisma, 'second'),
      createTestUser(prisma, 'stranger'),
    ]);
    draft = await createTrip('draft');
    published = await createTrip('published');
    draftPost = await addPost(draft.id);
    await addPost(published.id);
    await join(draft.id, collab, new Date('2026-11-01T00:00:00Z'));
    await join(published.id, collab);
    await prisma.story.create({
      data: {
        ownerId: owner.id,
        tripId: draft.id,
        s3Key: `users/${owner.id}/stories/${randomUUID()}.jpg`,
        keepOnTrip: true,
        storyDate: new Date('2026-09-12'),
        expiresAt: new Date(Date.now() + 60_000),
      },
    });
    locationId = (
      await prisma.location.create({
        data: {
          provider: 'geoapify',
          providerPlaceId: `test-${randomUUID()}`,
          name: 'Miradouro',
          latitude: 38.71,
          longitude: -9.13,
        },
      })
    ).id;
  });

  afterAll(async () => {
    await prisma.user.deleteMany({
      where: { id: { in: [owner, collab, second, stranger].map((u) => u.id) } },
    });
    await prisma.location.deleteMany({ where: { id: locationId } });
    await app.close();
  });

  describe('seeing a draft', () => {
    it('lets a collaborator read the trip, its posts and its stories', async () => {
      const trip = await http()
        .get(`/api/trips/${draft.id}`)
        .set(as(collab))
        .expect(200);
      expect((trip.body as TripResponse).myRole).toBe('collaborator');

      const posts = await http()
        .get(`/api/trips/${draft.id}/posts`)
        .set(as(collab))
        .expect(200);
      const items = (posts.body as PaginatedResponse<PostResponse>).items;
      expect(items.map((p) => p.id)).toEqual([draftPost.id]);

      await http()
        .get(`/api/posts/${draftPost.id}`)
        .set(as(collab))
        .expect(200);

      const stories = await http()
        .get(`/api/trips/${draft.id}/stories`)
        .set(as(collab))
        .expect(200);
      expect((stories.body as { items: unknown[] }).items).toHaveLength(1);
    });

    it("shows the draft on the owner's profile to a collaborator", async () => {
      const res = await http()
        .get(`/api/users/${owner.id}/trips`)
        .set(as(collab))
        .expect(200);
      const ids = (res.body as PaginatedResponse<TripResponse>).items.map(
        (t) => t.id,
      );
      expect(ids).toContain(draft.id);
    });

    it('still hides the draft from a stranger', async () => {
      for (const path of [
        `/api/trips/${draft.id}`,
        `/api/trips/${draft.id}/posts`,
        `/api/trips/${draft.id}/stories`,
        `/api/posts/${draftPost.id}`,
      ]) {
        await http().get(path).set(as(stranger)).expect(404);
      }
      const res = await http()
        .get(`/api/users/${owner.id}/trips`)
        .set(as(stranger))
        .expect(200);
      const ids = (res.body as PaginatedResponse<TripResponse>).items.map(
        (t) => t.id,
      );
      expect(ids).not.toContain(draft.id);
    });

    it('sets myRole for the owner, a collaborator and everyone else', async () => {
      const role = async (user: User) =>
        (
          (
            await http()
              .get(`/api/trips/${published.id}`)
              .set(as(user))
              .expect(200)
          ).body as TripResponse
        ).myRole;
      expect(await role(owner)).toBe('owner');
      expect(await role(collab)).toBe('collaborator');
      expect(await role(stranger)).toBeNull();
    });

    it('keeps the draft out of search for a collaborator', async () => {
      const res = await http()
        .get('/api/search')
        .query({ q: draft.title, type: 'trips' })
        .set(as(collab))
        .expect(200);
      const ids = (res.body as { items: { id: string }[] }).items.map(
        (t) => t.id,
      );
      expect(ids).not.toContain(draft.id);
    });
  });

  describe('owner-only writes', () => {
    it('is a 403 for a collaborator editing, publishing or deleting the trip', async () => {
      await http()
        .patch(`/api/trips/${draft.id}`)
        .set(as(collab))
        .send({ title: 'Mine now' })
        .expect(403);
      await http()
        .post(`/api/trips/${draft.id}/publish`)
        .set(as(collab))
        .expect(403);
      await http().delete(`/api/trips/${draft.id}`).set(as(collab)).expect(403);
      expect(
        await prisma.trip.findUniqueOrThrow({ where: { id: draft.id } }),
      ).toMatchObject({ title: draft.title, status: 'draft' });
    });

    it('is a 403 for a collaborator adding, editing or deleting posts', async () => {
      await http()
        .post('/api/posts')
        .set(as(collab))
        .send({
          tripId: draft.id,
          visitedOn: '2026-09-13',
          media: [
            {
              s3Key: `users/${collab.id}/posts/${randomUUID()}.jpg`,
              mediaType: 'image',
            },
          ],
        })
        .expect(403);
      await http()
        .patch(`/api/posts/${draftPost.id}`)
        .set(as(collab))
        .send({ caption: 'Mine now' })
        .expect(403);
      await http()
        .delete(`/api/posts/${draftPost.id}`)
        .set(as(collab))
        .expect(403);
      expect(await prisma.post.count({ where: { tripId: draft.id } })).toBe(1);
    });

    it('is still a 404 for a stranger', async () => {
      await http()
        .patch(`/api/trips/${draft.id}`)
        .set(as(stranger))
        .send({ title: 'Mine now' })
        .expect(404);
      await http()
        .delete(`/api/posts/${draftPost.id}`)
        .set(as(stranger))
        .expect(404);
    });
  });

  describe('likes, comments and saves on a draft', () => {
    it('are closed to a collaborator', async () => {
      await http()
        .post(`/api/posts/${draftPost.id}/like`)
        .set(as(collab))
        .expect(403);
      await http()
        .post(`/api/posts/${draftPost.id}/comments`)
        .set(as(collab))
        .send({ body: 'Looks great' })
        .expect(403);
      await http()
        .post(`/api/posts/${draftPost.id}/save`)
        .set(as(collab))
        .expect(403);
      await http()
        .post(`/api/trips/${draft.id}/save`)
        .set(as(collab))
        .expect(403);
      expect(
        await prisma.postLike.count({ where: { postId: draftPost.id } }),
      ).toBe(0);
      expect(
        await prisma.comment.count({ where: { postId: draftPost.id } }),
      ).toBe(0);
    });

    it('are still a 404 for a stranger', async () => {
      await http()
        .post(`/api/posts/${draftPost.id}/like`)
        .set(as(stranger))
        .expect(404);
      await http()
        .post(`/api/posts/${draftPost.id}/comments`)
        .set(as(stranger))
        .send({ body: 'Hi' })
        .expect(404);
    });

    it('can still be read by a collaborator, since the owner can like and comment on their own draft', async () => {
      const comment = await prisma.comment.create({
        data: {
          postId: draftPost.id,
          authorId: owner.id,
          body: 'Note to self',
        },
      });
      await prisma.postLike.create({
        data: { postId: draftPost.id, userId: owner.id },
      });
      try {
        for (const path of [
          `/api/posts/${draftPost.id}/comments`,
          `/api/posts/${draftPost.id}/likes`,
          `/api/comments/${comment.id}/replies`,
        ]) {
          await http().get(path).set(as(collab)).expect(200);
          await http().get(path).set(as(stranger)).expect(404);
        }
        // Deleting is a write, so it's closed like commenting
        await http()
          .delete(`/api/comments/${comment.id}`)
          .set(as(collab))
          .expect(403);
      } finally {
        await prisma.comment.deleteMany({ where: { postId: draftPost.id } });
        await prisma.postLike.deleteMany({ where: { postId: draftPost.id } });
      }
    });
  });

  describe('GET /api/trips/:id/members', () => {
    let trip: Trip;

    beforeAll(async () => {
      trip = await createTrip('published');
      // Joined in the opposite order to their ids' creation, so the order
      // comes from joinedAt
      await join(trip.id, second, new Date('2026-11-01T00:00:00Z'));
      await join(trip.id, collab, new Date('2026-11-02T00:00:00Z'));
    });

    it('lists the owner first, then collaborators by join date', async () => {
      for (const viewer of [owner, collab]) {
        const res = await http()
          .get(`/api/trips/${trip.id}/members`)
          .set(as(viewer))
          .expect(200);
        const { items } = res.body as TripMembersResponse;
        expect(items.map((m) => [m.id, m.role])).toEqual([
          [owner.id, 'owner'],
          [second.id, 'collaborator'],
          [collab.id, 'collaborator'],
        ]);
        expect(items[0].joinedAt).toBe(trip.createdAt.toISOString());
        expect(items[1].joinedAt).toBe('2026-11-01T00:00:00.000Z');
      }
    });

    it("is a 404 for anyone who isn't on the trip, even once it's published", async () => {
      await http()
        .get(`/api/trips/${trip.id}/members`)
        .set(as(stranger))
        .expect(404);
      await http()
        .get(`/api/trips/${randomUUID()}/members`)
        .set(as(owner))
        .expect(404);
    });
  });

  describe('DELETE /api/trips/:id/members/:userId', () => {
    let trip: Trip;

    beforeEach(async () => {
      trip = await createTrip('draft');
      await join(trip.id, collab);
      await join(trip.id, second);
    });

    const remove = (viewer: User, userId: string) =>
      http().delete(`/api/trips/${trip.id}/members/${userId}`).set(as(viewer));

    it('lets a collaborator leave, and they lose access right away', async () => {
      await http().get(`/api/trips/${trip.id}`).set(as(collab)).expect(200);
      await remove(collab, collab.id).expect(204);
      await http().get(`/api/trips/${trip.id}`).set(as(collab)).expect(404);
      await http()
        .get(`/api/trips/${trip.id}/members`)
        .set(as(collab))
        .expect(404);
    });

    it('lets the owner remove a collaborator, keeping the places they added', async () => {
      await prisma.tripBucketItem.create({
        data: { tripId: trip.id, locationId, addedById: second.id },
      });
      await remove(owner, second.id).expect(204);
      await http().get(`/api/trips/${trip.id}`).set(as(second)).expect(404);
      expect(
        await prisma.tripBucketItem.count({ where: { tripId: trip.id } }),
      ).toBe(1);
      expect(
        await prisma.tripMember.findMany({
          where: { tripId: trip.id },
          select: { userId: true },
        }),
      ).toEqual([{ userId: collab.id }]);
    });

    it("doesn't let a collaborator remove anyone else", async () => {
      await remove(collab, second.id).expect(403);
      await remove(collab, owner.id).expect(403);
      expect(
        await prisma.tripMember.count({ where: { tripId: trip.id } }),
      ).toBe(2);
    });

    it("doesn't let the owner remove themselves", async () => {
      await remove(owner, owner.id).expect(400);
    });

    it("is a no-op for someone who isn't on the trip", async () => {
      await remove(owner, stranger.id).expect(204);
      await remove(collab, collab.id).expect(204);
      await remove(collab, collab.id).expect(404);
      expect(
        await prisma.tripMember.count({ where: { tripId: trip.id } }),
      ).toBe(1);
    });

    it("is a 404 for a stranger, so they can't learn who's on it", async () => {
      await remove(stranger, collab.id).expect(404);
    });
  });

  describe('GET /api/me/trips/planning', () => {
    let planner: User;
    let friend: User;
    let trips: Trip[];

    beforeAll(async () => {
      [planner, friend] = await Promise.all([
        createTestUser(prisma, 'planner'),
        createTestUser(prisma, 'friend'),
      ]);
      const make = (
        ownerId: string,
        start: string,
        status: 'draft' | 'published',
      ) =>
        prisma.trip.create({
          data: {
            ownerId,
            title: `Planning ${start}`,
            destination: 'Porto, Portugal',
            startDate: new Date(start),
            endDate: new Date(start),
            status,
            publishedAt: status === 'published' ? new Date() : null,
          },
        });
      trips = [
        await make(planner.id, '2026-03-01', 'draft'),
        await make(friend.id, '2026-05-01', 'draft'),
        await make(planner.id, '2026-05-01', 'published'),
        await make(friend.id, '2026-07-01', 'published'),
        await make(planner.id, '2026-09-01', 'draft'),
      ];
      // The planner joined both of the friend's trips, and a third person
      // joined one of the planner's own
      await join(trips[1].id, planner);
      await join(trips[3].id, planner);
      await join(trips[4].id, second);
      // A trip the planner isn't on, which must not appear
      await make(friend.id, '2026-08-01', 'published');
      await prisma.tripBucketItem.create({
        data: { tripId: trips[1].id, locationId, addedById: friend.id },
      });
    });

    afterAll(async () => {
      await prisma.user.deleteMany({
        where: { id: { in: [planner.id, friend.id] } },
      });
    });

    async function page(cursor?: string) {
      const res = await http()
        .get('/api/me/trips/planning')
        .query({ limit: 2, ...(cursor && { cursor }) })
        .set(as(planner))
        .expect(200);
      return res.body as PaginatedResponse<PlanningTripResponse>;
    }

    // Every page, two at a time
    async function allPages() {
      const seen: PlanningTripResponse[] = [];
      let cursor: string | undefined;
      do {
        const next = await page(cursor);
        expect(next.items.length).toBeLessThanOrEqual(2);
        seen.push(...next.items);
        cursor = next.nextCursor ?? undefined;
      } while (cursor);
      return seen;
    }

    it('lists owned and joined trips, newest start first, with no repeats across pages', async () => {
      const ids = (await allPages()).map((t) => t.id);
      expect(new Set(ids).size).toBe(ids.length);
      // Newest start date first, then by id (descending) for the two trips
      // that start on the same day
      const sameDay = [trips[1].id, trips[2].id].sort().reverse();
      expect(ids).toEqual([trips[4].id, trips[3].id, ...sameDay, trips[0].id]);
    });

    it('returns myRole, memberCount and bucketCount', async () => {
      const byId = new Map((await allPages()).map((t) => [t.id, t]));
      expect(byId.get(trips[4].id)).toMatchObject({
        myRole: 'owner',
        memberCount: 2,
        bucketCount: 0,
        status: 'draft',
      });
      expect(byId.get(trips[1].id)).toMatchObject({
        myRole: 'collaborator',
        memberCount: 2,
        bucketCount: 1,
        status: 'draft',
      });
      expect(byId.get(trips[3].id)).toMatchObject({
        myRole: 'collaborator',
        status: 'published',
      });
      expect(byId.get(trips[0].id)).toMatchObject({
        myRole: 'owner',
        memberCount: 1,
      });
    });

    it('rejects a cursor from another list', async () => {
      const profile = await http()
        .get(`/api/users/${planner.id}/trips`)
        .query({ limit: 1 })
        .set(as(planner))
        .expect(200);
      const cursor = (profile.body as PaginatedResponse<TripResponse>)
        .nextCursor;
      expect(cursor).toBeTruthy();
      await http()
        .get('/api/me/trips/planning')
        .query({ cursor })
        .set(as(planner))
        .expect(400);
    });
  });
});

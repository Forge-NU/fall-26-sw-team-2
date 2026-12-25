import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { Post, Trip, User } from '../src/generated/prisma/client';
import { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, createTestUser } from './utils/test-app';

type Items = { items: { id: string }[] };

// Report and block (#176 SAFE-1), end to end against Postgres
describe('Report and block (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let alice: User;
  let bob: User;
  let carol: User;
  let bobTrip: Trip;
  let bobPost: Post;

  const as = (user: User) => ({ 'x-test-user': user.id });
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    alice = await createTestUser(prisma, 'alice');
    bob = await createTestUser(prisma, 'bob');
    carol = await createTestUser(prisma, 'carol');
    bobTrip = await prisma.trip.create({
      data: {
        ownerId: bob.id,
        title: 'Lisbon',
        destination: 'Lisbon, Portugal',
        startDate: new Date('2026-09-12'),
        endDate: new Date('2026-09-16'),
        status: 'published',
        publishedAt: new Date(),
      },
    });
    bobPost = await prisma.post.create({
      data: {
        tripId: bobTrip.id,
        visitedOn: new Date('2026-09-13'),
        customLocationName: 'Somewhere',
      },
    });
  });

  afterEach(async () => {
    const ids = [alice.id, bob.id, carol.id];
    await prisma.block.deleteMany({ where: { blockerId: { in: ids } } });
    await prisma.follow.deleteMany({ where: { followerId: { in: ids } } });
    await prisma.tripInvite.deleteMany({ where: { inviterId: { in: ids } } });
    await prisma.tripMember.deleteMany({ where: { userId: { in: ids } } });
    await prisma.postLike.deleteMany({ where: { userId: { in: ids } } });
    await prisma.postSave.deleteMany({ where: { userId: { in: ids } } });
    await prisma.tripSave.deleteMany({ where: { userId: { in: ids } } });
    await prisma.story.deleteMany({ where: { ownerId: { in: ids } } });
    await prisma.comment.deleteMany({ where: { postId: bobPost.id } });
    await prisma.report.deleteMany({ where: { reporterId: { in: ids } } });
  });

  afterAll(async () => {
    await prisma.user.deleteMany({
      where: { id: { in: [alice.id, bob.id, carol.id] } },
    });
    await app.close();
  });

  it('hides each other everywhere, both ways, until unblocked', async () => {
    // Follows both ways, and a comment from bob on his own post
    await http().post(`/api/users/${bob.id}/follow`).set(as(alice)).expect(201);
    await http().post(`/api/users/${alice.id}/follow`).set(as(bob)).expect(201);
    await http()
      .post(`/api/posts/${bobPost.id}/comments`)
      .set(as(bob))
      .send({ body: 'My post' })
      .expect(201);

    await http().post(`/api/users/${bob.id}/block`).set(as(alice)).expect(204);
    // Repeating is fine
    await http().post(`/api/users/${bob.id}/block`).set(as(alice)).expect(204);

    expect(
      await prisma.follow.count({
        where: { followerId: { in: [alice.id, bob.id] } },
      }),
    ).toBe(0);

    // Profiles are 404 in both directions
    await http().get(`/api/users/id/${bob.id}`).set(as(alice)).expect(404);
    await http().get(`/api/users/${bob.username}`).set(as(alice)).expect(404);
    await http().get(`/api/users/id/${alice.id}`).set(as(bob)).expect(404);

    // Bob's trips and posts don't list for alice
    const trips = await http()
      .get(`/api/users/${bob.id}/trips`)
      .set(as(alice))
      .expect(200);
    expect((trips.body as Items).items).toEqual([]);
    const posts = await http()
      .get(`/api/users/${bob.id}/posts`)
      .set(as(alice))
      .expect(200);
    expect((posts.body as Items).items).toEqual([]);

    // Neither can follow or comment on the other
    await http().post(`/api/users/${alice.id}/follow`).set(as(bob)).expect(404);
    await http()
      .post(`/api/posts/${bobPost.id}/comments`)
      .set(as(alice))
      .send({ body: 'Hi' })
      .expect(404);
    await http()
      .get(`/api/posts/${bobPost.id}/comments`)
      .set(as(alice))
      .expect(404);

    // Carol, who blocked nobody, still sees everything
    await http().get(`/api/users/id/${bob.id}`).set(as(carol)).expect(200);
    const carolComments = await http()
      .get(`/api/posts/${bobPost.id}/comments`)
      .set(as(carol))
      .expect(200);
    expect((carolComments.body as Items).items).toHaveLength(1);

    // Alice's list and status; bob can't see that he's blocked
    const list = await http().get('/api/me/blocks').set(as(alice)).expect(200);
    expect((list.body as Items).items.map((u) => u.id)).toEqual([bob.id]);
    const status = await http()
      .get(`/api/users/${alice.id}/block-status`)
      .set(as(bob))
      .expect(200);
    expect(status.body).toEqual({ isBlocked: false });

    // Only alice can lift it
    await http()
      .delete(`/api/users/${alice.id}/block`)
      .set(as(bob))
      .expect(204);
    await http().get(`/api/users/id/${bob.id}`).set(as(alice)).expect(404);
    await http()
      .delete(`/api/users/${bob.id}/block`)
      .set(as(alice))
      .expect(204);
    await http().get(`/api/users/id/${bob.id}`).set(as(alice)).expect(200);
  });

  it("hides a blocked commenter's comments on someone else's post", async () => {
    await http()
      .post(`/api/posts/${bobPost.id}/comments`)
      .set(as(carol))
      .send({ body: 'From carol' })
      .expect(201);
    await http()
      .post(`/api/users/${carol.id}/block`)
      .set(as(alice))
      .expect(204);

    const res = await http()
      .get(`/api/posts/${bobPost.id}/comments`)
      .set(as(alice))
      .expect(200);
    expect((res.body as Items).items).toEqual([]);
  });

  it('cancels pending trip invites between the two', async () => {
    const invite = await prisma.tripInvite.create({
      data: { tripId: bobTrip.id, inviterId: bob.id, inviteeId: alice.id },
    });

    await http().post(`/api/users/${bob.id}/block`).set(as(alice)).expect(204);

    const after = await prisma.tripInvite.findUniqueOrThrow({
      where: { id: invite.id },
    });
    expect(after.status).toBe('cancelled');
    expect(after.respondedAt).not.toBeNull();
    expect(await prisma.block.count({ where: { blockerId: alice.id } })).toBe(
      1,
    );
  });

  it.each(['the viewer', 'the owner'])(
    "won't open, like or save by id when %s blocked",
    async (blocker) => {
      await prisma.story.create({
        data: {
          ownerId: bob.id,
          tripId: bobTrip.id,
          s3Key: `users/${bob.id}/stories/kept.jpg`,
          keepOnTrip: true,
          storyDate: new Date('2026-09-13'),
        },
      });
      const [from, to] = blocker === 'the viewer' ? [alice, bob] : [bob, alice];
      await http().post(`/api/users/${to.id}/block`).set(as(from)).expect(204);

      const reads = [
        `/api/trips/${bobTrip.id}`,
        `/api/trips/${bobTrip.id}/posts`,
        `/api/trips/${bobTrip.id}/stories`,
        `/api/posts/${bobPost.id}`,
        `/api/posts/${bobPost.id}/likes`,
      ];
      for (const path of reads) {
        await http().get(path).set(as(alice)).expect(404);
        await http().get(path).set(as(carol)).expect(200);
      }

      const writes = [
        `/api/posts/${bobPost.id}/like`,
        `/api/posts/${bobPost.id}/save`,
        `/api/trips/${bobTrip.id}/save`,
      ];
      for (const path of writes) {
        await http().post(path).set(as(alice)).expect(404);
        await http().delete(path).set(as(alice)).expect(404);
      }
      const mine = { where: { userId: alice.id } };
      expect(await prisma.postLike.count(mine)).toBe(0);
      expect(await prisma.postSave.count(mine)).toBe(0);
      expect(await prisma.tripSave.count(mine)).toBe(0);
    },
  );

  it("won't let a blocked collaborator like or save", async () => {
    await prisma.tripMember.create({
      data: { tripId: bobTrip.id, userId: alice.id },
    });
    await http().post(`/api/users/${alice.id}/block`).set(as(bob)).expect(204);

    await http()
      .post(`/api/posts/${bobPost.id}/like`)
      .set(as(alice))
      .expect(404);
    await http()
      .post(`/api/posts/${bobPost.id}/save`)
      .set(as(alice))
      .expect(404);
    await http()
      .post(`/api/trips/${bobTrip.id}/save`)
      .set(as(alice))
      .expect(404);
  });

  it("closes comment threads by id on a blocked person's post", async () => {
    const comment = async (user: User) => {
      const res = await http()
        .post(`/api/posts/${bobPost.id}/comments`)
        .set(as(user))
        .send({ body: 'Nice' })
        .expect(201);
      return (res.body as { id: string }).id;
    };
    const fromCarol = await comment(carol);
    const fromAlice = await comment(alice);
    await http().post(`/api/users/${alice.id}/block`).set(as(bob)).expect(204);

    await http()
      .get(`/api/comments/${fromCarol}/replies`)
      .set(as(alice))
      .expect(404);
    await http()
      .delete(`/api/comments/${fromAlice}`)
      .set(as(alice))
      .expect(404);
    expect(await prisma.comment.count({ where: { id: fromAlice } })).toBe(1);
  });

  it("won't block yourself or someone who doesn't exist", async () => {
    await http()
      .post(`/api/users/${alice.id}/block`)
      .set(as(alice))
      .expect(400);
    await http()
      .post('/api/users/user_nobody/block')
      .set(as(alice))
      .expect(404);
  });

  it('stores one open report per reporter and target', async () => {
    const body = { targetType: 'post', targetId: bobPost.id, reason: 'spam' };
    await http().post('/api/reports').set(as(alice)).send(body).expect(204);
    await http().post('/api/reports').set(as(alice)).send(body).expect(204);
    expect(await prisma.report.count({ where: { reporterId: alice.id } })).toBe(
      1,
    );

    await http()
      .post('/api/reports')
      .set(as(alice))
      .send({
        targetType: 'user',
        targetId: bob.id,
        reason: 'other',
        details: 'x'.repeat(501),
      })
      .expect(400);
    await http()
      .post('/api/reports')
      .set(as(alice))
      .send({ ...body, reason: 'not-a-reason' })
      .expect(400);
    await http()
      .post('/api/reports')
      .set(as(alice))
      .send({ ...body, targetId: '00000000-0000-4000-8000-000000000000' })
      .expect(404);
  });
});

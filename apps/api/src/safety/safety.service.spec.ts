import { BadRequestException, NotFoundException } from '@nestjs/common';
import { BlocksService } from './blocks.service';
import { ReportsService } from './reports.service';
import { assertNotBlocked, isBlockedEitherWay } from '../common/blocks';
import type { PrismaService } from '../prisma/prisma.service';
import type { StorageService } from '../storage/storage.service';

const storage = {
  getReadUrl: (key: string) => Promise.resolve(`signed:${key}`),
} as unknown as StorageService;

const POST_ID = '22222222-2222-4222-8222-222222222222';

describe('BlocksService', () => {
  const setup = () => {
    const tx = {
      user: { findUnique: jest.fn().mockResolvedValue({ id: 'bob' }) },
      block: { upsert: jest.fn().mockResolvedValue({}) },
      follow: { deleteMany: jest.fn().mockResolvedValue({ count: 2 }) },
      tripInvite: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
    };
    const prisma = {
      $transaction: jest.fn((fn: (t: typeof tx) => Promise<unknown>) => fn(tx)),
      block: {
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
        findUnique: jest.fn().mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([]),
      },
    };
    return {
      tx,
      prisma,
      service: new BlocksService(prisma as unknown as PrismaService, storage),
    };
  };

  it('blocks, drops follows both ways and cancels pending invites', async () => {
    const { tx, service } = setup();
    await service.block('alice', 'bob');

    expect(tx.block.upsert).toHaveBeenCalledWith({
      where: { blockerId_blockedId: { blockerId: 'alice', blockedId: 'bob' } },
      update: {},
      create: { blockerId: 'alice', blockedId: 'bob' },
    });
    expect(tx.follow.deleteMany).toHaveBeenCalledWith({
      where: {
        OR: [
          { followerId: 'alice', followingId: 'bob' },
          { followerId: 'bob', followingId: 'alice' },
        ],
      },
    });
    expect(tx.tripInvite.updateMany).toHaveBeenCalledWith({
      where: {
        status: 'pending',
        OR: [
          { inviterId: 'alice', inviteeId: 'bob' },
          { inviterId: 'bob', inviteeId: 'alice' },
        ],
      },
      data: { status: 'cancelled', respondedAt: expect.any(Date) as Date },
    });
  });

  it("won't block yourself", async () => {
    const { service } = setup();
    await expect(service.block('alice', 'alice')).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('404s for a user that does not exist', async () => {
    const { tx, service } = setup();
    tx.user.findUnique.mockResolvedValue(null);
    await expect(service.block('alice', 'ghost')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(tx.block.upsert).not.toHaveBeenCalled();
  });

  it('unblocks only your own block', async () => {
    const { prisma, service } = setup();
    await service.unblock('alice', 'bob');
    expect(prisma.block.deleteMany).toHaveBeenCalledWith({
      where: { blockerId: 'alice', blockedId: 'bob' },
    });
  });

  it('lists blocked accounts, newest first', async () => {
    const { prisma, service } = setup();
    const blockedAt = new Date('2026-12-08T12:00:00Z');
    prisma.block.findMany.mockResolvedValue([
      {
        createdAt: blockedAt,
        blocked: {
          id: 'bob',
          username: 'bob',
          firstName: 'Bob',
          lastName: 'B',
          avatarUrl: 'https://img.clerk.com/bob',
        },
      },
    ]);
    await expect(service.list('alice')).resolves.toEqual({
      items: [
        {
          id: 'bob',
          username: 'bob',
          firstName: 'Bob',
          lastName: 'B',
          avatarUrl: 'https://img.clerk.com/bob',
          blockedAt: blockedAt.toISOString(),
        },
      ],
    });
  });
});

describe('ReportsService', () => {
  const setup = () => {
    const prisma = {
      user: { findUnique: jest.fn().mockResolvedValue({ id: 'bob' }) },
      post: { findUnique: jest.fn().mockResolvedValue({ id: POST_ID }) },
      comment: { findUnique: jest.fn().mockResolvedValue(null) },
      story: { findUnique: jest.fn().mockResolvedValue(null) },
      report: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({}),
      },
    };
    return {
      prisma,
      service: new ReportsService(prisma as unknown as PrismaService),
    };
  };

  it('stores a report for a post that exists', async () => {
    const { prisma, service } = setup();
    await service.create('alice', {
      targetType: 'post',
      targetId: POST_ID,
      reason: 'spam',
      details: '',
    });
    expect(prisma.report.create).toHaveBeenCalledWith({
      data: {
        reporterId: 'alice',
        targetType: 'post',
        targetId: POST_ID,
        reason: 'spam',
        details: null,
      },
    });
  });

  it("doesn't add a second open report for the same thing", async () => {
    const { prisma, service } = setup();
    prisma.report.findFirst.mockResolvedValue({ id: 'r1' });
    await service.create('alice', {
      targetType: 'user',
      targetId: 'bob',
      reason: 'harassment',
    });
    expect(prisma.report.create).not.toHaveBeenCalled();
  });

  it('404s for a missing target or a non-UUID content id', async () => {
    const { prisma, service } = setup();
    await expect(
      service.create('alice', {
        targetType: 'comment',
        targetId: POST_ID,
        reason: 'hate',
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      service.create('alice', {
        targetType: 'post',
        targetId: 'not-a-uuid',
        reason: 'hate',
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.post.findUnique).not.toHaveBeenCalled();
  });
});

describe('block helpers', () => {
  it('checks both directions and ignores yourself', async () => {
    const prisma = { block: { findFirst: jest.fn().mockResolvedValue(null) } };
    await expect(isBlockedEitherWay(prisma as never, 'a', 'a')).resolves.toBe(
      false,
    );
    expect(prisma.block.findFirst).not.toHaveBeenCalled();

    prisma.block.findFirst.mockResolvedValue({ blockerId: 'b' });
    await expect(
      assertNotBlocked(prisma as never, 'a', 'b', 'Post'),
    ).rejects.toThrow('Post not found');
    expect(prisma.block.findFirst).toHaveBeenCalledWith({
      where: {
        OR: [
          { blockerId: 'a', blockedId: 'b' },
          { blockerId: 'b', blockedId: 'a' },
        ],
      },
      select: { blockerId: true },
    });
  });
});

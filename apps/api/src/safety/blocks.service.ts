import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { BlockStatus, BlockedUsersResponse } from 'shared-types';
import { Prisma } from '../generated/prisma/client';
import { lockTripsForUpdate } from '../trips/trip-locks';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { toUserSummary, userSummarySelect } from '../common/user-summary';

// The most blocked accounts Settings lists. Nobody realistically blocks more.
const MAX_LISTED_BLOCKS = 500;

function involving(userId: string): Prisma.TripWhereInput {
  return {
    OR: [
      { ownerId: userId },
      { members: { some: { userId } } },
      { invites: { some: { inviteeId: userId, status: 'pending' } } },
    ],
  };
}

async function separateOnTrips(
  tx: Prisma.TransactionClient,
  blockerId: string,
  blockedId: string,
) {
  const where = { AND: [involving(blockerId), involving(blockedId)] };
  const found = await tx.trip.findMany({ where, select: { id: true } });
  if (found.length === 0) return;
  await lockTripsForUpdate(
    tx,
    found.map((trip) => trip.id),
  );

  const trips = await tx.trip.findMany({
    where,
    select: {
      id: true,
      ownerId: true,
      members: {
        where: { userId: { in: [blockerId, blockedId] } },
        select: { userId: true },
      },
    },
  });
  const leaving = trips.map((trip) => {
    const joined = (userId: string) =>
      trip.ownerId === userId || trip.members.some((m) => m.userId === userId);
    const blockedGoes =
      trip.ownerId === blockerId || (joined(blockerId) && !joined(blockedId));
    return { tripId: trip.id, userId: blockedGoes ? blockedId : blockerId };
  });
  if (leaving.length === 0) return;

  await tx.tripMember.deleteMany({ where: { OR: leaving } });
  const invites = await tx.tripInvite.findMany({
    where: {
      status: 'pending',
      OR: leaving.map(({ tripId, userId }) => ({ tripId, inviteeId: userId })),
    },
    select: { id: true },
  });
  if (invites.length === 0) return;

  const inviteIds = invites.map((invite) => invite.id);
  await tx.tripInvite.updateMany({
    where: { id: { in: inviteIds }, status: 'pending' },
    data: { status: 'cancelled', respondedAt: new Date() },
  });
  await tx.notification.updateMany({
    where: { inviteId: { in: inviteIds }, readAt: null },
    data: { readAt: new Date() },
  });
}

@Injectable()
export class BlocksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  async block(blockerId: string, blockedId: string): Promise<void> {
    if (blockerId === blockedId) {
      throw new BadRequestException('Cannot block yourself');
    }
    await this.prisma.$transaction(async (tx) => {
      const target = await tx.user.findUnique({
        where: { id: blockedId },
        select: { id: true },
      });
      if (!target) throw new NotFoundException('User not found');

      await tx.block.upsert({
        where: { blockerId_blockedId: { blockerId, blockedId } },
        update: {},
        create: { blockerId, blockedId },
      });
      await tx.follow.deleteMany({
        where: {
          OR: [
            { followerId: blockerId, followingId: blockedId },
            { followerId: blockedId, followingId: blockerId },
          ],
        },
      });
      await separateOnTrips(tx, blockerId, blockedId);
    });
  }

  /** Unblocks a user. Follows dropped by the block don't come back. */
  async unblock(blockerId: string, blockedId: string): Promise<void> {
    await this.prisma.block.deleteMany({ where: { blockerId, blockedId } });
  }

  async status(blockerId: string, blockedId: string): Promise<BlockStatus> {
    const row = await this.prisma.block.findUnique({
      where: { blockerId_blockedId: { blockerId, blockedId } },
      select: { blockerId: true },
    });
    return { isBlocked: row !== null };
  }

  /** The accounts the user blocked, newest first, for Settings */
  async list(blockerId: string): Promise<BlockedUsersResponse> {
    const rows = await this.prisma.block.findMany({
      where: { blockerId },
      orderBy: [{ createdAt: 'desc' }, { blockedId: 'asc' }],
      take: MAX_LISTED_BLOCKS,
      select: { createdAt: true, blocked: { select: userSummarySelect } },
    });
    const items = await Promise.all(
      rows.map(async (row) => ({
        ...(await toUserSummary(row.blocked, this.storage)),
        blockedAt: row.createdAt.toISOString(),
      })),
    );
    return { items };
  }
}

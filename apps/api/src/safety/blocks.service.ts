import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { BlockStatus, BlockedUsersResponse } from 'shared-types';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { toUserSummary, userSummarySelect } from '../common/user-summary';

// The most blocked accounts Settings lists. Nobody realistically blocks more.
const MAX_LISTED_BLOCKS = 500;

@Injectable()
export class BlocksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  /**
   * Blocks a user. Safe to repeat. Drops follows both ways and cancels
   * pending trip invites between the two, in one transaction.
   */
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
      await tx.tripInvite.updateMany({
        where: {
          status: 'pending',
          OR: [
            { inviterId: blockerId, inviteeId: blockedId },
            { inviterId: blockedId, inviteeId: blockerId },
          ],
        },
        data: { status: 'cancelled', respondedAt: new Date() },
      });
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

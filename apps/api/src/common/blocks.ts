import { NotFoundException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';

// Blocks work both ways (#176 SAFE-1): if either person blocked the other,
// neither sees the other's trips, posts, stories, comments or profile, and
// they can't follow, comment on or invite each other. These helpers are the
// one place that rule is written, for Prisma queries and raw SQL.

/** Users with no block either way between them and the viewer */
export function notBlockedWith(viewerId: string): Prisma.UserWhereInput {
  return {
    blocksMade: { none: { blockedId: viewerId } },
    blocksReceived: { none: { blockerId: viewerId } },
  };
}

/** The same rule in raw SQL, for a column holding a user id (e.g. t.owner_id) */
export function notBlockedSql(viewerId: string, userColumn: Prisma.Sql) {
  return Prisma.sql`NOT EXISTS (
    SELECT 1 FROM blocks b
    WHERE (b.blocker_id = ${viewerId} AND b.blocked_id = ${userColumn})
       OR (b.blocker_id = ${userColumn} AND b.blocked_id = ${viewerId})
  )`;
}

/** Whether either person has blocked the other */
export async function isBlockedEitherWay(
  prisma: Pick<Prisma.TransactionClient, 'block'>,
  a: string,
  b: string,
): Promise<boolean> {
  if (a === b) return false;
  const row = await prisma.block.findFirst({
    where: {
      OR: [
        { blockerId: a, blockedId: b },
        { blockerId: b, blockedId: a },
      ],
    },
    select: { blockerId: true },
  });
  return row !== null;
}

export async function isBlockedWithAny(
  prisma: Pick<Prisma.TransactionClient, 'block'>,
  userId: string,
  otherIds: string[],
): Promise<boolean> {
  const row = await prisma.block.findFirst({
    where: {
      OR: [
        { blockerId: userId, blockedId: { in: otherIds } },
        { blockerId: { in: otherIds }, blockedId: userId },
      ],
    },
    select: { blockerId: true },
  });
  return row !== null;
}

/**
 * Throws a 404 when either person has blocked the other. A 404 rather than a
 * 403, so a blocked person can't tell they were blocked from the response.
 */
export async function assertNotBlocked(
  prisma: Pick<Prisma.TransactionClient, 'block'>,
  viewerId: string,
  otherId: string,
  kind = 'User',
): Promise<void> {
  if (await isBlockedEitherWay(prisma, viewerId, otherId)) {
    throw new NotFoundException(`${kind} not found`);
  }
}

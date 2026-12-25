import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, Trip } from '../generated/prisma/client';
import { daysBetween, parseDateOnly, todayUtc } from '../common/dates';
import type { TripRole } from 'shared-types';
import { notBlockedWith } from '../common/blocks';

// Shared trip rules from DOC-1 (#33). Feed, map, search, profiles and stories
// should use these instead of rewriting them.

// Visibility has two levels (#129 DOC-3, #133 COLLAB-2):
//
// - Seeing a trip: everyone once it's published, and its members (the owner
//   and collaborators) always. The trip page uses this: the trip, its posts
//   and its stories.
// - Published or own: everyone once it's published, and its owner always.
//   Likes, comments and saves use this, so they stay closed on a draft even
//   to collaborators. So do search, the map and the feed, which never show
//   someone else's draft.

// Select this on a trip (as `members`) so canViewTrip and roleOnTrip can tell
// whether the viewer is on it without another query. At most one row.
export function viewerMembership(viewerId: string) {
  return {
    where: { userId: viewerId },
    select: { userId: true },
  } satisfies Prisma.Trip$membersArgs;
}

export function ownerBlocks(viewerId: string) {
  return {
    blocksMade: {
      where: { blockedId: viewerId },
      select: { blockedId: true },
    },
    blocksReceived: {
      where: { blockerId: viewerId },
      select: { blockerId: true },
    },
  } satisfies Prisma.UserSelect;
}

export type TripAccess = Pick<Trip, 'ownerId' | 'status'> & {
  // From viewerMembership(viewerId)
  members: { userId: string }[];
  owner: { blocksMade: object[]; blocksReceived: object[] };
};

function isBlockedByOrFromOwner({ owner }: Pick<TripAccess, 'owner'>) {
  return owner.blocksMade.length > 0 || owner.blocksReceived.length > 0;
}

export function visibleTripWhere(viewerId: string): Prisma.TripWhereInput {
  return {
    OR: [
      // Someone else's published trip, unless either blocked the other (#176)
      { status: 'published', owner: notBlockedWith(viewerId) },
      { ownerId: viewerId },
      { members: { some: { userId: viewerId } } },
    ],
  };
}

export function canViewTrip(viewerId: string, trip: TripAccess): boolean {
  if (roleOnTrip(viewerId, trip) !== null) return true;
  return trip.status === 'published' && !isBlockedByOrFromOwner(trip);
}

// tripRole for a trip that's already loaded with viewerMembership
export function roleOnTrip(
  viewerId: string,
  trip: Pick<TripAccess, 'ownerId' | 'members'>,
): TripRole | null {
  if (trip.ownerId === viewerId) return 'owner';
  return trip.members.some((m) => m.userId === viewerId)
    ? 'collaborator'
    : null;
}

export function publishedOrOwnTripWhere(
  viewerId: string,
): Prisma.TripWhereInput {
  return {
    OR: [
      { status: 'published', owner: notBlockedWith(viewerId) },
      { ownerId: viewerId },
    ],
  };
}

export function isPublishedOrOwnTrip(
  viewerId: string,
  trip: Pick<Trip, 'ownerId' | 'status'>,
): boolean {
  return trip.status === 'published' || trip.ownerId === viewerId;
}

type EngageKind = 'Trip' | 'Post' | 'Comment';

/**
 * For reading a trip's likes and comments: a 404 if the viewer can't see the
 * trip, so drafts don't leak. Collaborators can read a draft's (the owner can
 * like and comment on their own draft).
 */
export function assertCanSee(
  viewerId: string,
  trip: TripAccess | null | undefined,
  kind: EngageKind,
): asserts trip is TripAccess {
  if (!trip || !canViewTrip(viewerId, trip)) {
    throw new NotFoundException(`${kind} not found`);
  }
}

/**
 * For liking, commenting and saving. A trip the viewer can't see is a 404, so
 * drafts don't leak. A draft they're a collaborator on is a 403: they can see
 * it, but likes, comments and saves only open once it's published.
 */
export function assertCanEngage(
  viewerId: string,
  trip: TripAccess | null | undefined,
  kind: EngageKind,
): asserts trip is TripAccess {
  assertCanSee(viewerId, trip, kind);
  if (trip.ownerId !== viewerId && isBlockedByOrFromOwner(trip)) {
    throw new NotFoundException(`${kind} not found`);
  }
  if (!isPublishedOrOwnTrip(viewerId, trip)) {
    throw new ForbiddenException(
      'Likes, comments and saves open once the trip is published',
    );
  }
}

// A trip is active when it's a draft and today is within its dates, inclusive.
// Only active trips can have stories linked to them (#23).
export function activeTripWhere(
  ownerId: string,
  today: Date,
): Prisma.TripWhereInput {
  return {
    ownerId,
    status: 'draft',
    startDate: { lte: today },
    endDate: { gte: today },
  };
}

export function isActiveTrip(
  trip: Pick<Trip, 'status' | 'startDate' | 'endDate'>,
  today: Date,
): boolean {
  return (
    trip.status === 'draft' && trip.startDate <= today && today <= trip.endDate
  );
}

// "Today" is the user's local date, sent by the app as YYYY-MM-DD. Every time
// zone is within a day of UTC, so anything further off is rejected. Without a
// date, falls back to the server's UTC date.
export function resolveToday(date?: string, now = new Date()): Date {
  const serverToday = todayUtc(now);
  if (!date) return serverToday;

  const today = parseDateOnly(date);
  if (Math.abs(daysBetween(serverToday, today)) > 1) {
    throw new BadRequestException(
      'date must be within one day of the current date',
    );
  }
  return today;
}

// Shared trips (#129 DOC-3, #131 COLLAB-1)

// A trip has one owner and up to 9 collaborators. Pending invites count too,
// so an owner can't invite more people than fit.
export const MAX_TRIP_PEOPLE = 10;

// The most places one trip's bucket holds
export const MAX_BUCKET_PLACES = 200;

/**
 * The viewer's role on a trip: 'owner', 'collaborator', or null for everyone
 * else, including when the trip doesn't exist. Every shared-trip permission
 * check starts here (see the permission table in
 * docs/architecture/shared-trips.md). One query.
 */
export async function tripRole(
  prisma: Pick<Prisma.TransactionClient, 'trip'>,
  tripId: string,
  viewerId: string,
): Promise<TripRole | null> {
  const trip = await prisma.trip.findUnique({
    where: { id: tripId },
    select: {
      ownerId: true,
      members: viewerMembership(viewerId),
    },
  });
  return trip ? roleOnTrip(viewerId, trip) : null;
}

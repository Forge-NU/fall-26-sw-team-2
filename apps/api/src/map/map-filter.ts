import { Prisma } from '../generated/prisma/client';
import type { LocationCategory, MapAudience } from 'shared-types';
import { notBlockedSql, notBlockedWith } from '../common/blocks';

// Which posts count on the map and on a location's pages (MAP-2 #46, rules in
// docs/architecture/map.md). The pins query is raw SQL and the location pages
// use Prisma, so each rule is written both ways here, side by side.
//
// - Only posts in published trips, except your own drafts on your own map
//   (audience=me, or userId=<you>). Collaborators don't see shared drafts
//   here: the map is published-or-own, like search.
// - audience: everyone, friends (people you follow, not you) or me.
// - userId: only that person's posts. A post's author is its trip's owner.
// - category: on the place, not the post.
export type MapFilter = {
  audience: MapAudience;
  userId?: string;
  category?: LocationCategory;
};

// Your own drafts only show on your own map
function showsOwnDrafts(viewerId: string, filter: MapFilter): boolean {
  return filter.audience === 'me' || filter.userId === viewerId;
}

/**
 * The SQL conditions on `t` (trips) and `l` (locations) for a post joined to
 * both. Every value is a bound parameter.
 */
export function mapFilterSql(viewerId: string, filter: MapFilter): Prisma.Sql {
  const conditions = [
    showsOwnDrafts(viewerId, filter)
      ? Prisma.sql`(t.status = 'published' OR t.owner_id = ${viewerId})`
      : Prisma.sql`t.status = 'published'`,
    // Nobody blocked either way (#176 SAFE-1)
    notBlockedSql(viewerId, Prisma.sql`t.owner_id`),
  ];
  if (filter.audience === 'friends') {
    conditions.push(
      Prisma.sql`t.owner_id IN (SELECT following_id FROM follows WHERE follower_id = ${viewerId})`,
    );
  } else if (filter.audience === 'me') {
    conditions.push(Prisma.sql`t.owner_id = ${viewerId}`);
  }
  if (filter.userId !== undefined) {
    conditions.push(Prisma.sql`t.owner_id = ${filter.userId}`);
  }
  if (filter.category !== undefined) {
    conditions.push(
      Prisma.sql`l.category = ${filter.category}::location_category`,
    );
  }
  return Prisma.join(conditions, ' AND ');
}

/** The same rules as mapFilterSql, on a post's trip (category aside) */
export function mapTripWhere(
  viewerId: string,
  filter: MapFilter,
): Prisma.TripWhereInput {
  const conditions: Prisma.TripWhereInput[] = [
    showsOwnDrafts(viewerId, filter)
      ? { OR: [{ status: 'published' }, { ownerId: viewerId }] }
      : { status: 'published' },
    { owner: notBlockedWith(viewerId) },
  ];
  if (filter.audience === 'friends') {
    conditions.push({
      owner: { followers: { some: { followerId: viewerId } } },
    });
  } else if (filter.audience === 'me') {
    conditions.push({ ownerId: viewerId });
  }
  if (filter.userId !== undefined) {
    conditions.push({ ownerId: filter.userId });
  }
  return { AND: conditions };
}

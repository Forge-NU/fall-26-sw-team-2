import { Prisma } from '../generated/prisma/client';
import type { MapBounds } from 'shared-types';
import { MapFilter, mapFilterSql } from './map-filter';
import { MAX_MAP_PINS, inViewportSql } from './map-viewport';

// The two pins queries (MAP-2 #46), as builders so the service and the
// EXPLAIN script (test/map-explain.ts) run exactly the same SQL.

// The matching posts at one place
export type PlaceRow = {
  id: string;
  post_count: number;
  rated: number;
  rating_sum: number;
};

// One grid cell's places, with the viewport's totals on every row
export type CellRow = {
  cx: number;
  cy: number;
  location_count: number;
  post_count: number;
  rated: number;
  rating_sum: number;
  latitude: number;
  longitude: number;
  south: number;
  north: number;
  west: number;
  east: number;
  first_id: string;
  total_locations: number;
  total_posts: number;
};

// Places in the viewport joined to their matching posts. The viewport box
// is the indexed condition (map_locations_point).
function matchingPosts(
  viewerId: string,
  filter: MapFilter,
  bounds: MapBounds,
): Prisma.Sql {
  return Prisma.sql`
    FROM locations l
    JOIN posts p ON p.location_id = l.id
    JOIN trips t ON t.id = p.trip_id
    WHERE ${inViewportSql(bounds)} AND ${mapFilterSql(viewerId, filter)}`;
}

/**
 * One row per place with matching posts, most posts first. Returns one more
 * than MAX_MAP_PINS, so the caller can tell when it's over the cap.
 */
export function buildPlacesSql(
  viewerId: string,
  filter: MapFilter,
  bounds: MapBounds,
): Prisma.Sql {
  return Prisma.sql`
    SELECT l.id::text AS id, count(*)::int AS post_count,
      count(p.rating)::int AS rated, coalesce(sum(p.rating), 0)::int AS rating_sum
    ${matchingPosts(viewerId, filter, bounds)}
    GROUP BY l.id
    ORDER BY post_count DESC, l.id
    LIMIT ${MAX_MAP_PINS + 1}`;
}

/**
 * One row per grid cell (gridFor in map-viewport.ts gives `cell`) with its
 * places' counts, combined rating, average position and bounds, plus the
 * viewport's totals. The grid has at most 289 cells in view; the LIMIT is a
 * backstop.
 */
export function buildClustersSql(
  viewerId: string,
  filter: MapFilter,
  bounds: MapBounds,
  cell: number,
): Prisma.Sql {
  return Prisma.sql`
    WITH places AS (
      SELECT l.id, l.latitude::float8 AS latitude, l.longitude::float8 AS longitude,
        count(*)::int AS post_count, count(p.rating)::int AS rated,
        coalesce(sum(p.rating), 0)::int AS rating_sum
      ${matchingPosts(viewerId, filter, bounds)}
      GROUP BY l.id
    )
    SELECT
      floor((longitude + 180) / ${cell}::float8)::int AS cx,
      floor((latitude + 90) / ${cell}::float8)::int AS cy,
      count(*)::int AS location_count,
      sum(post_count)::int AS post_count,
      sum(rated)::int AS rated,
      sum(rating_sum)::int AS rating_sum,
      avg(latitude) AS latitude, avg(longitude) AS longitude,
      min(latitude) AS south, max(latitude) AS north,
      min(longitude) AS west, max(longitude) AS east,
      min(id::text) AS first_id,
      (sum(count(*)) OVER ())::int AS total_locations,
      (sum(sum(post_count)) OVER ())::int AS total_posts
    FROM places
    GROUP BY cx, cy
    ORDER BY post_count DESC, cx, cy
    LIMIT ${MAX_MAP_PINS}`;
}

// One person's matching posts at a place (GET /api/locations/:id/people)
export type PersonRow = {
  owner_id: string;
  save_count: number;
  review_count: number;
  post_count: number;
  trip_id: string;
  trip_title: string;
};

/**
 * The people with matching posts at one place, with their saves and reviews
 * there, ordered by `sort`. A post's author is its trip's owner. Saves are
 * counted per post first, so joining them can't multiply the other counts.
 */
export function buildPeopleSql(
  viewerId: string,
  filter: MapFilter,
  locationId: string,
  sort: 'saves' | 'reviews',
  limit: number,
): Prisma.Sql {
  const order =
    sort === 'reviews'
      ? Prisma.sql`review_count DESC, save_count DESC`
      : Prisma.sql`save_count DESC, review_count DESC`;
  return Prisma.sql`
    WITH matching AS (
      SELECT t.owner_id, t.id AS trip_id, t.title AS trip_title, p.rating,
        p.created_at, p.id,
        (SELECT count(*) FROM post_saves s WHERE s.post_id = p.id)::int AS saves
      FROM posts p
      JOIN trips t ON t.id = p.trip_id
      JOIN locations l ON l.id = p.location_id
      WHERE p.location_id = ${locationId}::uuid AND ${mapFilterSql(viewerId, filter)}
    )
    SELECT owner_id,
      sum(saves)::int AS save_count,
      count(rating)::int AS review_count,
      count(*)::int AS post_count,
      (array_agg(trip_id ORDER BY created_at DESC, id DESC))[1] AS trip_id,
      (array_agg(trip_title ORDER BY created_at DESC, id DESC))[1] AS trip_title
    FROM matching
    GROUP BY owner_id
    ORDER BY ${order}, post_count DESC, owner_id
    LIMIT ${limit}`;
}

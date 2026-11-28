import { Prisma } from '../generated/prisma/client';
import type { MapBounds } from 'shared-types';

// The viewport and the clustering grid (MAP-2 #46, docs/architecture/map.md).

/** The most pins GET /api/map/pins returns */
export const MAX_MAP_PINS = 300;

// The grid has at most this many cells across the viewport's longer side,
// before snapping. Snapping can add one, so at most 17 x 17 = 289 cells are
// in view, under MAX_MAP_PINS.
const GRID_CELLS_ACROSS = 16;

// Cells never get smaller than 360 / 2^MAX_ZOOM degrees (about 4 cm), so a
// zero-sized viewport still has a grid
const MAX_ZOOM = 30;

/** true when west > east: the viewport crosses the antimeridian */
export function crossesAntimeridian(bounds: MapBounds): boolean {
  return bounds.west > bounds.east;
}

/** Degrees of longitude in view, counting across the antimeridian */
export function viewportWidth(bounds: MapBounds): number {
  return crossesAntimeridian(bounds)
    ? bounds.east + 360 - bounds.west
    : bounds.east - bounds.west;
}

/**
 * `l` (locations) is in the viewport. Uses the map_locations_point GiST
 * index: one box, or two when the viewport crosses the antimeridian.
 */
export function inViewportSql(bounds: MapBounds): Prisma.Sql {
  const point = Prisma.sql`point(l.longitude::float8, l.latitude::float8)`;
  const box = (west: number, east: number) =>
    Prisma.sql`${point} <@ box(point(${west}::float8, ${bounds.south}::float8), point(${east}::float8, ${bounds.north}::float8))`;
  return crossesAntimeridian(bounds)
    ? Prisma.sql`(${box(bounds.west, 180)} OR ${box(-180, bounds.east)})`
    : box(bounds.west, bounds.east);
}

/**
 * The clustering grid for this viewport. Cells are squares of 360 / 2^zoom
 * degrees, lined up with the whole world rather than the viewport, so the
 * same places stay in the same cluster as the map pans. Each zoom halves the
 * cell, and the zoom is the largest one where the viewport is at most
 * GRID_CELLS_ACROSS cells across. A cell edge always falls on the
 * antimeridian (360 is a whole number of cells), so no cell spans it.
 */
export function gridFor(bounds: MapBounds): { zoom: number; cell: number } {
  const span = Math.max(viewportWidth(bounds), bounds.north - bounds.south);
  const target = span / GRID_CELLS_ACROSS;
  const zoom =
    target > 0
      ? Math.min(MAX_ZOOM, Math.max(0, Math.floor(Math.log2(360 / target))))
      : MAX_ZOOM;
  return { zoom, cell: 360 / 2 ** zoom };
}

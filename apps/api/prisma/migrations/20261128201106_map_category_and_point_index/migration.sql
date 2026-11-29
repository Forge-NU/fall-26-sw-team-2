-- MAP-2 (#46): a place's category, and an index for the map's viewport box.
-- Prisma's generated migration also tried to drop SRCH-3's raw search
-- indexes; those lines were removed.

-- CreateEnum
CREATE TYPE "location_category" AS ENUM ('food', 'hotels', 'sightseeing', 'activities');

-- AlterTable
ALTER TABLE "locations" ADD COLUMN     "category" "location_category";

-- The viewport query is point(longitude, latitude) <@ box(...), one box, or
-- two when the viewport crosses the antimeridian
CREATE INDEX IF NOT EXISTS map_locations_point ON locations USING gist (point(longitude::float8, latitude::float8));

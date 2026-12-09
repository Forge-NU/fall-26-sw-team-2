-- #262 LOC-7: store Google place IDs, not Google's place content.
-- Google's terms allow keeping a place ID forever and its coordinates for up
-- to 30 days; nothing else (name, address, city, region, country, area).
-- LOC-8 (#263) fills those into responses live.

ALTER TABLE "locations"
  ALTER COLUMN "name" DROP NOT NULL,
  ALTER COLUMN "latitude" DROP NOT NULL,
  ALTER COLUMN "longitude" DROP NOT NULL,
  -- When Google's coordinates were fetched. The refresh job re-fetches them
  -- after 27 days and clears any it couldn't refresh by 30.
  ADD COLUMN "coordinates_fetched_at" TIMESTAMP(3),
  -- When Google answered NOT_FOUND for the place. The row stays so its posts
  -- keep working; the app shows "Place no longer available".
  ADD COLUMN "unavailable_at" TIMESTAMP(3);

-- Google rows made before this (LOC-6) lose the content they copied
UPDATE "locations"
SET "name" = NULL, "address" = NULL, "city" = NULL, "region" = NULL,
    "country_code" = NULL, "area" = NULL,
    "coordinates_fetched_at" = COALESCE("coordinates_fetched_at", now())
WHERE "provider" = 'google';

-- Only Google rows may leave the name empty, and they must
ALTER TABLE "locations" ADD CONSTRAINT "locations_name_check"
  CHECK ("provider" = 'google' OR "name" IS NOT NULL);
ALTER TABLE "locations" ADD CONSTRAINT "locations_google_content_check"
  CHECK ("provider" <> 'google' OR (
    "name" IS NULL AND "address" IS NULL AND "city" IS NULL
    AND "region" IS NULL AND "country_code" IS NULL AND "area" IS NULL));
-- Google rows say when their coordinates were fetched; others never do
ALTER TABLE "locations" ADD CONSTRAINT "locations_coordinates_fetched_check"
  CHECK (("provider" = 'google') = ("coordinates_fetched_at" IS NOT NULL));
-- Both coordinates or neither, and only a Google row may have neither
ALTER TABLE "locations" ADD CONSTRAINT "locations_point_check"
  CHECK (("latitude" IS NULL) = ("longitude" IS NULL)
    AND ("latitude" IS NOT NULL OR "provider" = 'google'));
ALTER TABLE "locations" ADD CONSTRAINT "locations_unavailable_check"
  CHECK ("unavailable_at" IS NULL OR "provider" = 'google');

-- The refresh job's scan: Google rows, oldest coordinates first
CREATE INDEX "locations_google_coordinates_idx" ON "locations" ("coordinates_fetched_at")
  WHERE "provider" = 'google';

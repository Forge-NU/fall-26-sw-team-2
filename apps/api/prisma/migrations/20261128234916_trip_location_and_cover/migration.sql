-- #163 REB-6: a trip's picked place and its trip photo. Both nullable, so
-- existing trips keep working unchanged.
--
-- Hand-trimmed: `prisma migrate dev` also wanted to drop the raw-SQL search
-- indexes from 20261111120000_advanced_search, which Prisma can't see. Those
-- drops are removed on purpose.

-- AlterTable
ALTER TABLE "trips" ADD COLUMN     "cover_media_id" UUID,
ADD COLUMN     "location_id" UUID;

-- CreateIndex
CREATE INDEX "trips_location_id_idx" ON "trips"("location_id");

-- AddForeignKey
ALTER TABLE "trips" ADD CONSTRAINT "trips_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trips" ADD CONSTRAINT "trips_cover_media_id_fkey" FOREIGN KEY ("cover_media_id") REFERENCES "post_media"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Trips have no description any more (the column stays, unused), so search
-- no longer matches on it and its trigram index has nothing to serve
DROP INDEX IF EXISTS search_trips_description_trgm;

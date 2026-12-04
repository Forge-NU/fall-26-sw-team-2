-- The neighbourhood or street a place is in, without the city (#136 BUCKET-1).
-- Nullable: existing rows stay null until they're resolved again.
ALTER TABLE "locations" ADD COLUMN "area" TEXT;

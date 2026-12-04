-- #217 LOC-4: places from search come from Geoapify (provider = 'geoapify').
-- 'mapbox' stays allowed until the staging cleanup re-resolves or deletes
-- those rows; a later migration can drop it from the list.
ALTER TABLE "locations" DROP CONSTRAINT "locations_provider_check";
ALTER TABLE "locations" ADD CONSTRAINT "locations_provider_check" CHECK ("provider" IN ('geoapify', 'mapbox', 'custom'));

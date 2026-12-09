-- #261 LOC-6: points of interest from search come from Google Places
-- (provider = 'google', provider_place_id = Google's place ID). Geoapify
-- stays for cities and countries and for rows made before this.
ALTER TABLE "locations" DROP CONSTRAINT "locations_provider_check";
ALTER TABLE "locations" ADD CONSTRAINT "locations_provider_check" CHECK ("provider" IN ('google', 'geoapify', 'mapbox', 'custom'));

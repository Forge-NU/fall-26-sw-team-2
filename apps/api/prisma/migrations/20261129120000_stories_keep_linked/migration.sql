-- #162 REB-5: a story with a trip always stays on it. There's no "linked but
-- not kept" state any more, so existing linked stories become kept. The API
-- now sets keep_on_trip from trip_id, and the column stays for the cleanup job.
-- Only stories still live: an expired one posted with "Add to trip" off is
-- waiting for the cleanup job, and keeping it would go against that choice.
UPDATE stories SET keep_on_trip = true
WHERE trip_id IS NOT NULL AND NOT keep_on_trip AND expires_at > now();

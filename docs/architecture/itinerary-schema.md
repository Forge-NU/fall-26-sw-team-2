# Itinerary Schema: Trips, Posts, Locations

## Overview

The rules for trips, posts, post media and locations. The feed, map, search, stories and profiles all read from these tables.

Columns are in `apps/api/prisma/models/`, request and response types in `apps/shared-types/src/` (`content.ts`, `locations.ts`). Table relationships and conventions are in [`data-model.md`](data-model.md). Product rules are in [`mvp-decisions.md`](../product/mvp-decisions.md); where the two disagree, that doc wins and this one should be fixed.

A trip is a dated itinerary made of posts. A post is media within a trip, with a date and an optional caption and location. Every post belongs to exactly one trip, and its author is always the trip's owner, so posts don't store an author.

## Data Model

Prisma can't express check constraints or triggers, so they're raw SQL in the migrations. Each model file says which apply.

### trips

- `status` is `draft` or `published`. `published_at` is set exactly when it's published, and the feed sorts by it.
- `end_date` can't be before `start_date`.
- `destination` is free text, for display only. `location_id` is the place picked in New trip: always a place from search, never a dropped pin, and null on older trips.
- The trip photo is the one the owner picked (`cover_media_id`, a photo on one of the trip's own posts), else the first photo of the trip's first post. Deleting the picked photo goes back to the default.
- Trips have no description. The `description` column is unused and kept so no data is lost.

#### Active trip

A trip is active when it's a draft and today falls between its start and end dates, inclusive. "Today" is the date in the user's time zone, sent by the app, not the server's (see [Trips](#trips-1)). Publishing ends the active period, even if the end date hasn't passed. Only active trips can have stories linked to them.

### posts

- A post has at most one of `location_id` (a place from search or a dropped pin) and `custom_location_name` (a name without a pin), or neither.
- `rating` is an optional 1 to 5 stars for the place, only with a `location_id`: a custom name or no location has no place to average into.
- `visited_on` must fall within the trip's dates. The API checks this, not the database, because the dates can change. A trip date change that would leave a post or kept story outside is rejected.
- A trip's posts are ordered by `visited_on`, then `created_at`. The app groups them into days by `visited_on`.
- A post has 1 to 30 media items.

### locations

| `provider` | What it is |
|---|---|
| `google` | A shared point of interest. Google's terms limit what is stored: see [Google places](locations.md#google-places-what-is-stored) |
| `geoapify` | A shared city, region or country, or an older point of interest. Geoapify's terms allow storing it |
| `mapbox` | Old rows only. Nothing creates new ones |
| `custom` | A dropped pin: see [Dropped pins](locations.md#dropped-pins) |

- Places from search are shared and never deleted. Rows are deduplicated by `(provider, provider_place_id)`, so two posts at the same place share one row, which is what lets the map and search group posts by place. `provider` is part of the key so providers' IDs can't collide.
- A pin is never deduplicated, belongs to whoever dropped it and to one post or story, and is deleted with it.
- A custom name without a pin is stored on the post, not as a row here.
- Rows are created by `POST /api/locations/resolve` ([`locations.md`](locations.md)).

### Place ratings

A place's rating is the average of the ratings on posts there in **published** trips, since drafts are hidden. There are no standalone reviews and no trip ratings.

The totals are stored on the location (`rating_count`, `rating_sum`), so search can filter with `rating_sum >= min * rating_count` without averaging posts on every query.

Only `refreshLocationRatings` (`apps/api/src/locations/location-ratings.ts`) writes them. It recomputes from the posts instead of adding and subtracting, so the totals can't drift. It runs in the same transaction as every write that can change them:

- A post created or deleted, or its rating or location changed (both the old and new location)
- A trip published or deleted
- An account deleted

The function's comment explains the locking (`FOR NO KEY UPDATE`, in id order) that keeps concurrent writes correct.

## Visibility

See [Visibility](data-model.md#visibility), and [shared trips](shared-trips.md#visibility-rules-in-code) for what collaborators can see and do.

## Deletion

Deletes are hard and cascade: see [Deletion](data-model.md#deletion) and [S3 objects](data-model.md#s3-objects). Editing a post's media also deletes the S3 objects of the items left out.

## API Contracts

All endpoints are under `/api` and need a Clerk session. The current user always comes from the session, never from the request body. Unknown body fields are rejected. Text limits are counted the way Postgres counts characters, so ❤️ (heart plus a variation selector) counts as 2.

Errors and cursor pagination are in [`api-conventions.md`](api-conventions.md).

Something you can't see is a `404`, not a `403`, so drafts don't leak. Something you can see but don't own is a `403` to change.

### Shared response shapes

`TripResponse` and `PostResponse` are in `apps/shared-types/src/content.ts`, `LocationResponse` in `locations.ts`, `UserSummary` in `index.ts`.

- `savedByMe`, `likedByMe` and `canInteract` are for the user making the request. See [`likes-and-saves.md`](likes-and-saves.md). `commentCount` includes replies ([`comments.md`](comments.md)).
- Media URLs are presigned S3 URLs that expire after an hour. Locally, with no `S3_BUCKET_NAME`, they point at `https://media.invalid/<key>`, which never loads.

### Trips

| Endpoint | Who | Behavior and errors |
|---|---|---|
| `POST /api/trips` | Anyone | Starts as a draft. `400` if the end is before the start, or `locationId` isn't a place from search |
| `GET /api/trips/:id` | Anyone who can see it | |
| `PATCH /api/trips/:id` | Owner | `null` clears `locationId` or `coverMediaId`. Status can't be changed here. `400` for a date change that would strand a post or kept story, or a `coverMediaId` that isn't a photo on this trip |
| `DELETE /api/trips/:id` | Owner | Permanent. The app asks to confirm |
| `POST /api/trips/:id/publish` | Owner | Can't be undone. Publishing again changes nothing. `400` if the trip has no posts |
| `GET /api/users/:userId/trips` | Anyone | Trips the user owns, newest start date first, drafts only for those who can see them |
| `GET /api/me/trips/active?date=` | Self | Own [active trips](#active-trip), for the story composer. Not paginated. `date` is the user's local date (default: server UTC date); `400` if more than a day from the server's, since every time zone is within one |

Members, invites and the Planning list are in [`shared-trips.md`](shared-trips.md).

### Posts

| Endpoint | Who | Behavior and errors |
|---|---|---|
| `POST /api/posts` | Trip owner | The app calls this only after every upload has succeeded. `400` for the rules below |
| `GET /api/posts/:id` | Anyone who can see the trip | |
| `PATCH /api/posts/:id` | Trip owner | See below. A post can't move to another trip |
| `DELETE /api/posts/:id` | Trip owner | Permanent |
| `GET /api/trips/:id/posts` | Anyone who can see the trip | Oldest first |
| `GET /api/users/:userId/posts` | Anyone | Newest first, same visibility as the user's trips |

Writing a post is a `400` when:

- A media key isn't the user's own post upload (`users/{userId}/posts/`), appears twice, or belongs to another post.
- A video has no `durationMs` (up to 60 seconds), or an image has one.
- `visitedOn` is outside the trip's dates.
- Both `locationId` and `customLocationName` are set, or there's a `rating` without a `locationId`.
- The location doesn't exist, or is a pin someone else dropped or another post or story uses.

On `PATCH`:

- Sending `locationId` or `customLocationName` replaces the other. Removing the location takes `{ "locationId": null, "customLocationName": null }`; a lone `null` is a `400`, so a client can't wipe the other kind by accident.
- Moving to another place or pin keeps the rating. Switching to a custom name or no location clears it.
- Moving off a dropped pin deletes the pin.
- `media` replaces the whole list.

## Not in the MVP

Cut, and listed so they don't get re-added by accident: trip and post visibility settings (`followers` / `private`), trip ratings, interest tags, tagging users in posts, several locations per post, posts without a trip, a `trip_items` join table, soft deletes, unpublishing, and per-day titles and notes. Adding any of these starts with a change to [`mvp-decisions.md`](../product/mvp-decisions.md).

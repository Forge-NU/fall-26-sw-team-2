# Itinerary Schema: Trips, Posts, Locations

Status: Built (schema), endpoints in review
Issue: #3

## Overview

This doc covers the data model and API contracts for trips, posts, post media, and locations. The feed, map, search, stories, and profiles all read from these tables.

The product rules come from DOC-1 (#33): [`docs/product/mvp-decisions.md`](../product/mvp-decisions.md), and the cross-feature data model is in [`docs/architecture/data-model.md`](data-model.md). If this doc disagrees with DOC-1, DOC-1 wins and this doc should be fixed.

Related work:
- #15 Auth/Users: defines `User`. Every user reference here is the Clerk user ID (a string like `user_123`).
- #37 LOC-1: validates the `locations` table against Mapbox and adds the endpoint that creates location rows. See [`locations.md`](locations.md).
- #38 MEDIA-1: the presigned upload endpoint that produces the S3 keys posts reference. See [`media-uploads.md`](media-uploads.md).
- #23 STORY-1: stories link to trips and use the active-trip rule below.
- #9 / #41 trip screens, #8 / #42 post composer, #12 / #27 feed: the screens these contracts support.

Conventions:
- Prisma models live in `apps/api/prisma/models/`, one file per model.
- Columns are snake_case and JSON is camelCase.
- Primary keys are UUIDs, except `users.id`.
- Dates without a time (`start_date`, `end_date`, `visited_on`) are `DATE` columns and `YYYY-MM-DD` strings in JSON.
- We store S3 keys, never URLs. The API turns keys into URLs when it reads a row.
- Prisma can't express check constraints, so they're raw SQL at the end of the migration that creates the table.

## Relationships

```mermaid
erDiagram
    users ||--o{ trips : owns
    trips ||--o{ posts : contains
    posts ||--|{ post_media : has
    locations |o--o{ posts : "tagged at"

    users {
        string id PK "Clerk user ID"
        string username
        string first_name
        string last_name
        string avatar_url "nullable"
    }
    trips {
        uuid id PK
        string owner_id FK
        string title
        string destination
        string description "nullable, unused since #163"
        uuid location_id FK "nullable"
        uuid cover_media_id FK "nullable"
        date start_date
        date end_date
        trip_status status "draft or published"
        timestamp published_at "nullable"
        timestamp created_at
        timestamp updated_at
    }
    posts {
        uuid id PK
        uuid trip_id FK
        uuid location_id FK "nullable"
        string custom_location_name "nullable"
        string caption "nullable"
        date visited_on
        smallint rating "nullable, 1-5"
        timestamp created_at
        timestamp updated_at
    }
    post_media {
        uuid id PK
        uuid post_id FK
        string s3_key UK
        media_type media_type
        smallint position
        int width "nullable"
        int height "nullable"
        int duration_ms "nullable"
        timestamp created_at
    }
    locations {
        uuid id PK
        string provider
        string provider_place_id
        string name
        string address "nullable"
        decimal latitude
        decimal longitude
        string city "nullable"
        string region "nullable"
        char country_code "nullable"
        int rating_count
        int rating_sum
        string created_by FK "nullable, pins only"
        timestamp created_at
        timestamp updated_at
    }
```

`users` is owned by #15. Only the fields this doc uses are shown.

A trip is a dated itinerary made of posts. A post is media within a trip, with a caption, a date, and an optional location (#143 POST-4). Every post belongs to exactly one trip, and a post's author is always its trip's owner, so posts don't store an author.

## Data Model

### Enums

| Enum | Values |
|---|---|
| `trip_status` | `draft`, `published` |
| `media_type` | `image`, `video` |

### trips

| Field | Type | Nullable | Default | Constraints | Description |
|---|---|---|---|---|---|
| `id` | UUID | No | Generated | Primary key | |
| `owner_id` | String | No | | FK `users.id`, on delete cascade | Trip creator |
| `title` | Varchar(100) | No | | | |
| `destination` | Varchar(100) | No | | | Free text, e.g. "Lisbon, Portugal". Display only, the map and search don't use it. |
| `description` | Varchar(1000) | Yes | `NULL` | | Unused since #163 REB-6: trips have no description. Kept so no data is lost; the API neither reads nor writes it. |
| `location_id` | UUID | Yes | `NULL` | FK `locations.id`, on delete restrict | The place picked in New trip (#163): always a place from search (a city, region or country), never a dropped pin. `NULL` on trips made before it existed. |
| `cover_media_id` | UUID | Yes | `NULL` | FK `post_media.id`, on delete set null | The trip photo the owner picked (#163), one of the trip's own post photos. `NULL` means the default. |
| `start_date` | Date | No | | | |
| `end_date` | Date | No | | `end_date >= start_date` | |
| `status` | `trip_status` | No | `draft` | | |
| `published_at` | Timestamp | Yes | `NULL` | Set exactly when `status = 'published'` | The feed sorts by it |
| `created_at` | Timestamp | No | Current timestamp | | |
| `updated_at` | Timestamp | No | Current timestamp | | |

Check constraints:
- `trips_dates_check`: `end_date >= start_date`
- `trips_published_at_check`: `(status = 'published') = (published_at IS NOT NULL)`

Indexes: `(owner_id, start_date)` for profiles and the active-trip lookup, `(status, published_at)` for the feed, `(location_id)`.

There's no cover image column. The trip card uses the first photo of the trip's first post.

#### Active trip

A trip is active when it's a draft and today falls between its start and end dates, inclusive:

```
status = 'draft' AND start_date <= today AND today <= end_date
```

"Today" is the date in the user's time zone, sent by the app (see [Active trips](#get-apimetripsactive)). Publishing a trip ends its active period, even if the end date hasn't passed. Only active trips can have stories linked to them (#23).

### posts

| Field | Type | Nullable | Default | Constraints | Description |
|---|---|---|---|---|---|
| `id` | UUID | No | Generated | Primary key | |
| `trip_id` | UUID | No | | FK `trips.id`, on delete cascade | |
| `location_id` | UUID | Yes | `NULL` | FK `locations.id`, on delete restrict | Set for a place from search or a dropped pin |
| `custom_location_name` | Varchar(100) | Yes | `NULL` | | Set for a custom name the user typed, without a pin |
| `caption` | Varchar(2200) | Yes | `NULL` | | |
| `visited_on` | Date | No | | | The day it happened. Must fall within the trip's dates (checked by the API). |
| `rating` | Smallint | Yes | `NULL` | 1 to 5, only with `location_id` | Optional star rating of the place. See [Place ratings](#place-ratings). |
| `created_at` | Timestamp | No | Current timestamp | | |
| `updated_at` | Timestamp | No | Current timestamp | | |

Check constraints:
- `posts_location_check`: at most one of `location_id` and `custom_location_name` is set, `NOT (location_id IS NOT NULL AND custom_location_name IS NOT NULL)`. Both null is a post with no location (#143 POST-4, migration `20261114120000_optional_post_location`). Until then it was exactly one.
- `posts_rating_check`: `rating BETWEEN 1 AND 5`.
- `posts_rating_location_check`: `rating IS NULL OR location_id IS NOT NULL`. A custom name or no location has no place to average into, so it can't be rated. A dropped pin is a `locations` row, so it can.

Trigger `posts_delete_unused_custom_location`: after a post is deleted or its `location_id` changes (including to `NULL` when the location is removed), deletes the old location if it's a dropped pin (`provider = 'custom'`) that no post or story uses any more. See [Dropped pins](locations.md#dropped-pins).

The database doesn't check that `visited_on` is within the trip's dates, because the trip's dates can change. The API checks it when a post is created or edited, and rejects a trip date change that would leave a post outside the new dates.

Posts in a trip are ordered by `visited_on`, then `created_at`. The app groups them into days by `visited_on`.

Indexes: `(trip_id, visited_on, created_at)` for the trip page, `(location_id)` for the map and location pages, `(created_at)` for recent posts.

A post must have 1 to 30 media items. The API enforces the minimum, and `post_media.position` caps the maximum.

### post_media

| Field | Type | Nullable | Default | Constraints | Description |
|---|---|---|---|---|---|
| `id` | UUID | No | Generated | Primary key | |
| `post_id` | UUID | No | | FK `posts.id`, on delete cascade | |
| `s3_key` | String | No | | Unique | Object key in the media bucket |
| `media_type` | `media_type` | No | | | Video upload is #53 MEDIA-2 |
| `position` | Smallint | No | | Unique with `post_id`, 0 to 29 | Carousel order |
| `width` | Integer | Yes | `NULL` | | Pixels |
| `height` | Integer | Yes | `NULL` | | Pixels |
| `duration_ms` | Integer | Yes | `NULL` | | Video only |
| `created_at` | Timestamp | No | Current timestamp | | |

Check constraint `post_media_position_check`: `position BETWEEN 0 AND 29`, which caps a post at 30 items.

### locations

Two kinds of row:

- **Place from search** (`provider = 'geoapify'`, #217 LOC-4; `mapbox` for rows from before it): shared. Two posts tagged at the same place share one row, which is what lets the map and place search group posts by place. Rows are deduplicated by `(provider, provider_place_id)`. We store `provider` so a second provider later doesn't cause ID collisions. Never deleted.
- **Dropped pin** (`provider = 'custom'`, #94 LOC-2): a spot the user placed on a map, with the name they typed. Never deduplicated (`provider_place_id` is a generated UUID), owned by `created_by`, and used by one post or story. Deleted once that post or story stops using it, or by the cleanup job if nothing used it within 24 hours. See [Dropped pins](locations.md#dropped-pins).

A custom name without a pin is stored on the post as `custom_location_name`, not as a row here.

| Field | Type | Nullable | Default | Constraints | Description |
|---|---|---|---|---|---|
| `id` | UUID | No | Generated | Primary key | |
| `provider` | Varchar(20) | No | | Unique with `provider_place_id`, `geoapify`, `mapbox` (old rows) or `custom` | |
| `provider_place_id` | String | No | | Unique with `provider` | The OpenStreetMap ID Geoapify returns (`w314752241`), or Geoapify's `place_id` when there's none, or a generated UUID for a pin |
| `name` | String | No | | | Display name, e.g. "Pastéis de Belém", or the name typed for a pin |
| `address` | String | Yes | `NULL` | | Formatted address |
| `latitude` | Decimal(9,6) | No | | -90 to 90 | |
| `longitude` | Decimal(9,6) | No | | -180 to 180 | |
| `city` | String | Yes | `NULL` | | |
| `region` | String | Yes | `NULL` | | State or province |
| `country_code` | Char(2) | Yes | `NULL` | | ISO 3166-1 alpha-2 |
| `rating_count` | Integer | No | `0` | | Rated posts here in published trips. Derived, see [Place ratings](#place-ratings). |
| `rating_sum` | Integer | No | `0` | | Sum of those ratings. The average is `rating_sum / rating_count`. |
| `created_by` | String | Yes | `NULL` | FK `users.id`, on delete set null | Who dropped the pin. Only set on pins. |
| `created_at` | Timestamp | No | Current timestamp | | |
| `updated_at` | Timestamp | No | Current timestamp | | |

Check constraints: `locations_latitude_check` and `locations_longitude_check` for the ranges above, `locations_rating_totals_check` (`rating_count >= 0 AND rating_sum BETWEEN rating_count AND 5 * rating_count`), which catches a broken recompute, `locations_provider_check` (`provider IN ('geoapify', 'mapbox', 'custom')`), and `locations_created_by_check` (`created_by IS NULL OR provider = 'custom'`).

Indexes: `(provider, provider_place_id)` unique, `(latitude, longitude)` for map bounding-box queries, `(created_by)`, and `(created_at) WHERE provider = 'custom'` for the cleanup job. We can move to PostGIS later if we need radius search.

Geoapify's terms allow storing these rows ([DOC-1](../product/mvp-decisions.md#locations)). Rows are created by `POST /api/locations/resolve` ([`locations.md`](locations.md)).

### Place ratings

RATE-1. A post can rate the place from search or dropped pin it's tagged at, 1 to 5 stars. A pin only ever has its one post, so its rating is that post's. A place's rating is the average of the ratings on posts there in **published** trips, since drafts are hidden from everyone but the owner. There are no standalone reviews and no trip ratings.

The totals are stored on the location (`rating_count`, `rating_sum`), so search can filter on a minimum rating with `rating_sum >= min * rating_count` (#93 SRCH-3) without averaging posts on every query.

`refreshLocationRatings(tx, locationIds)` in `apps/api/src/locations/location-ratings.ts` is the only thing that writes them. It recomputes each location's totals with `count(rating)` and `sum(rating)` over its posts in published trips, instead of adding and subtracting, so the totals can't drift. It runs in the same transaction as every write that can change them:

| Write | Locations refreshed |
|---|---|
| Post created | Its location |
| Post's `rating`, `locationId` or `customLocationName` changed | The old and the new location |
| Post deleted | Its location |
| Trip published | The locations of its rated posts |
| Trip deleted | The locations of its rated posts |
| Account deleted | The locations of the rated posts in all of the user's trips |

Concurrency: callers make their change first. The function then locks the location rows `FOR NO KEY UPDATE`, in id order, and recomputes in a separate statement, which under READ COMMITTED sees everything committed before it got the lock. So whichever transaction locks last counts everyone's changes. It uses `NO KEY UPDATE` because the `posts.location_id` foreign key takes `KEY SHARE` on the location when a post is written, and `FOR UPDATE` would deadlock two posts going in at the same place.

## Visibility

Everything is public once published, and visibility is decided by the trip.

`canView(viewer, trip)` is true when `trip.status = 'published'` or `trip.owner_id = viewer`.

- A post can be seen when its trip can be seen.
- A draft trip, or a post in one, returns 404 to anyone but the owner, not 403, so we don't reveal that it exists.
- Changing a trip or a post the viewer can see but doesn't own returns 403.
- A user's trip list includes drafts only when the viewer is that user.
- The feed, map, search, and location pages only include rows from published trips. The rule is in one Prisma `where` helper, `visibleTripWhere(viewerId)` in `apps/api/src/trips/trip-rules.ts`, so other services don't each rewrite it.

## Deletion

There are no soft deletes. Deleting a row deletes everything under it through `ON DELETE CASCADE`.

| Foreign key | On delete |
|---|---|
| `trips.owner_id` → `users` | Cascade |
| `posts.trip_id` → `trips` | Cascade |
| `post_media.post_id` → `posts` | Cascade |
| `posts.location_id` → `locations` | Restrict. places from search are shared and never deleted. A dropped pin is deleted by the `posts_delete_unused_custom_location` trigger once its post is gone. |
| `locations.created_by` → `users` | Set null (the pin itself goes with its post or story) |

So deleting an account deletes the user's trips, which deletes their posts and media rows. Stories (#23), likes and saves (#49), and comments (#50) add their own cascades to `trips` and `posts`.

Cascades remove rows but not S3 objects. Trip and post deletes:
1. Read the `post_media.s3_key` values that are about to go.
2. Delete the rows in one transaction.
3. After the transaction commits, delete the objects with `DeleteObjects`, in batches of up to 1,000 keys.

If step 3 fails, the keys are logged and the delete stays in place. An object without a row is harmless and can be swept later. The same applies to media removed from a post when it's edited.

Account deletion (`DELETE /api/me`, #15) doesn't go through these endpoints, so it has to collect the user's media keys itself (or delete the `users/{userId}/` prefix).

## API Contracts

All endpoints are under `/api` and require a valid Clerk session (the `ClerkAuthGuard` from #15). The current user always comes from the session, never from the request body.

Errors use NestJS's default shape until API-1 (#28) adds the shared error filter:

```json
{ "statusCode": 404, "message": "Trip not found", "error": "Not Found" }
```

Validation errors (400) return `message` as a list of strings. Unknown fields in a request body are rejected. Text limits are counted the way Postgres counts characters, so an emoji like ❤️ (heart plus a variation selector) counts as 2.

List endpoints use cursor pagination: `?cursor=<from the last page>&limit=<1-50, default 20>` returns `{ "items": [...], "nextCursor": "..." | null }`. `nextCursor` is `null` on the last page. A malformed cursor, or one from another list, returns 400, and the app should reload from the first page. See "Cursor-Based Pagination" in [api-conventions.md](api-conventions.md).

### Shared response shapes

These are in `shared-types`: trips and posts in `content.ts`, `LocationResponse` in `locations.ts`, `UserSummary` in `index.ts`.

`UserSummary` (fields from #15's `User`):
```json
{ "id": "user_123", "username": "mayachen", "firstName": "Maya", "lastName": "Chen", "avatarUrl": "https://..." | null }
```

`Trip`:
```json
{
  "id": "uuid",
  "owner": UserSummary,
  "title": "5 Days in Lisbon",
  "destination": "Lisbon, Portugal",
  "location": Location | null,
  "startDate": "2026-09-12",
  "endDate": "2026-09-16",
  "status": "draft" | "published",
  "publishedAt": "2026-09-18T15:00:00.000Z" | null,
  "postCount": 6,
  "coverImageUrl": "https://..." | null,
  "coverMediaId": "uuid" | null,
  "saveCount": 3,
  "savedByMe": false,
  "createdAt": "2026-09-10T12:00:00.000Z",
  "updatedAt": "2026-09-18T15:00:00.000Z"
}
```

- `location` is the place picked in New trip, or `null` on older trips. `destination` is the display text either way.
- `coverImageUrl` is the trip photo the owner picked (`coverMediaId`), else the first photo of the trip's first post, or `null` if the trip has no photos yet. If the picked photo is deleted, `coverMediaId` goes back to `null`.
- `saveCount` and `savedByMe` come from #49 ([`likes-and-saves.md`](likes-and-saves.md)). `savedByMe` is for the user making the request.
- The number of days is `endDate - startDate + 1`, so it isn't returned.

`Location`:
```json
{
  "id": "uuid",
  "provider": "geoapify",
  "providerPlaceId": "dXJuOm1ieHBvaTo...",
  "name": "Pastéis de Belém",
  "address": "R. de Belém 84-92, 1300-085 Lisboa" | null,
  "latitude": 38.697464,
  "longitude": -9.203213,
  "city": "Lisbon" | null,
  "region": "Lisbon" | null,
  "countryCode": "PT" | null,
  "rating": { "average": 4.3, "count": 3 } | null
}
```

- `rating` is the place's rating from posts in published trips, with `average` rounded to one decimal. It's `null` until the place has a rating.

`Post`:
```json
{
  "id": "uuid",
  "tripId": "uuid",
  "author": UserSummary,
  "caption": "Six pastéis between the two of us. No regrets." | null,
  "visitedOn": "2026-09-12",
  "location": Location | null,
  "customLocationName": "Tia Rosa's kitchen" | null,
  "rating": 5 | null,
  "media": [
    { "id": "uuid", "mediaType": "image", "url": "https://...", "width": 1080, "height": 1350, "durationMs": null }
  ],
  "likeCount": 12,
  "saveCount": 2,
  "commentCount": 4,
  "likedByMe": true,
  "savedByMe": false,
  "canInteract": true,
  "createdAt": "2026-09-12T18:40:00.000Z",
  "updatedAt": "2026-09-12T18:40:00.000Z"
}
```

- At most one of `location` and `customLocationName` is set. Both are `null` for a post with no location.
- `rating` is this post's 1 to 5 star rating of its place. It's always `null` with a `customLocationName` or no location.
- `location.provider` is `geoapify` for a place from search (`mapbox` for rows from before #217) and `custom` for a dropped pin.
- `media` is in carousel order.
- Media URLs are presigned S3 GET URLs that expire after an hour. Locally, with no `S3_BUCKET_NAME` set, they point at `https://media.invalid/<key>`, which never loads.
- `likeCount`, `saveCount`, `likedByMe` and `savedByMe` come from #49 ([`likes-and-saves.md`](likes-and-saves.md)). The flags are for the user making the request. `commentCount` (every comment, replies included) comes from #50 ([`comments.md`](comments.md)).
- `canInteract` is whether the user making the request can like, comment on and save the post. It's `false` for a collaborator on a draft, since those open once the trip is published, so the app can hide the buttons.

### Trips

#### `POST /api/trips`

Request:
```json
{
  "title": "5 Days in Lisbon",
  "destination": "Lisbon, Portugal",
  "locationId": "uuid",
  "startDate": "2026-09-12",
  "endDate": "2026-09-16"
}
```

- `title` and `destination`: required, 1 to 100 characters. Leading and trailing spaces are trimmed.
- `locationId`: optional. The place from `POST /api/locations/resolve`; it must be a place from search, not a dropped pin.
- There's no `description` (#163); sending one is a `400`.
- `startDate` and `endDate`: required. `endDate` can't be before `startDate`. Past and future dates are both allowed.

Every trip starts as a draft. Response `201`: `Trip`.

Errors: `400` for validation, including an end date before the start date, or a `locationId` that isn't a place from search.

#### `GET /api/trips/:id`

Response `200`: `Trip`.

Errors: `404` if the trip doesn't exist, or it's a draft and the viewer isn't the owner.

#### `PATCH /api/trips/:id`

Owner only. Any of `title`, `destination`, `locationId`, `coverMediaId`, `startDate`, `endDate`. Send `null` for `locationId` or `coverMediaId` to clear it. `coverMediaId` must be a photo (not a video) on one of this trip's posts. Status can't be changed here (see publish).

Response `200`: `Trip`.

Errors:
- `400` for validation, if the new dates would put the end before the start, if any of the trip's posts would fall outside the new dates, if `locationId` isn't a place from search, or if `coverMediaId` isn't one of this trip's photos.
- `403` if the viewer can see the trip but doesn't own it.
- `404` as in `GET`.

#### `DELETE /api/trips/:id`

Owner only. Permanently deletes the trip, its posts, and their media, including the S3 objects. Stories, likes, saves, and comments on it go with it once those tables exist. The app shows the confirmation prompt.

Response `204`. Errors: `403`, `404` as in `PATCH`.

#### `POST /api/trips/:id/publish`

Owner only. Sets `status` to `published` and `publishedAt` to now. From then on the trip and its posts are visible to everyone. Publishing can't be undone. Publishing an already-published trip succeeds without changing it.

Response `200`: `Trip`.

Errors: `400` if the trip has no posts, and `403` and `404` as in `PATCH`.

#### `GET /api/users/:userId/trips`

Paginated `Trip` list for a profile, newest start date first. Includes drafts only when `userId` is the current user.

Errors: `404` if the user doesn't exist.

#### `GET /api/me/trips/active`

The current user's active trips (see [Active trip](#active-trip)), newest start date first. The story composer uses this to suggest a trip, and to list the trips a story can be linked to.

Query: `?date=YYYY-MM-DD`, the user's local date. Optional, and defaults to the server's UTC date. It has to be within one day of the server's UTC date, since every time zone is.

Response `200`:
```json
{ "items": [ Trip ] }
```

It isn't paginated, since a user only has a handful of trips whose dates include today.

Errors: `400` if `date` isn't a valid date or is more than a day away from the server's date.

### Posts

#### `POST /api/posts`

Request:
```json
{
  "tripId": "uuid",
  "visitedOn": "2026-09-12",
  "caption": "Six pastéis between the two of us. No regrets.",
  "locationId": "uuid",
  "rating": 5,
  "media": [
    { "s3Key": "users/user_123/posts/uuid.jpg", "mediaType": "image", "width": 1080, "height": 1350 }
  ]
}
```

- `tripId`: required. Only the trip's owner can add posts to it.
- `visitedOn`: required, within the trip's dates. The app fills it in with today if today is within the trip's dates, otherwise the trip's start date.
- `caption`: optional, up to 2,200 characters.
- Location: optional. At most one of `locationId` (an existing location row, from `POST /api/locations/resolve`) and `customLocationName` (1 to 100 characters). Leave both out for a post with no location.
- `rating`: optional, a whole number from 1 to 5, and only with a `locationId`. It counts toward the place's rating once the trip is published.
- `media`: 1 to 30 items, in carousel order. Each `s3Key` has to be one of the current user's post uploads (it starts with `users/{userId}/posts/`, the key scheme from #38), can't appear twice, and can't already belong to another post. `width` and `height` (1 to 20,000 px) and `durationMs` (up to 60,000) are optional.

The app only calls this after every upload has succeeded.

Response `201`: `Post`.

Errors:
- `400` for validation, both `locationId` and `customLocationName`, a `visitedOn` outside the trip's dates, a location that doesn't exist, a dropped pin someone else dropped or another post or story already uses, a `rating` outside 1 to 5 or without a `locationId`, or an invalid or already-used media key.
- `403` if the trip is published but belongs to someone else.
- `404` if the trip doesn't exist, or it's someone else's draft.

#### `GET /api/posts/:id`

Response `200`: `Post`.

Errors: `404` if the post doesn't exist, or its trip is a draft and the viewer isn't the owner.

#### `PATCH /api/posts/:id`

Trip owner only. Any of:
- `visitedOn`, `caption` (send `null` to clear it)
- `locationId` or `customLocationName`. Sending one replaces the other (the other can be left out or sent as `null`), and sending both with values is a 400.
- To remove the location, send `{ "locationId": null, "customLocationName": null }` (#143 POST-4). A lone `null` (`{ "locationId": null }` on its own) is a 400, so a client can't wipe the other kind of location by accident.
- `rating` (1 to 5, or `null` to clear it). Moving the post to another place from search or pin keeps its rating. Moving it off a dropped pin, or removing its location, deletes the pin. Switching to a `customLocationName` or removing the location clears the rating and refreshes the old place's totals. Sending a `rating` in the same request, or rating a post that has a custom name or no location, is a 400.
- `media`, which replaces the whole list. Items that are left out are deleted, including their S3 objects.

A post can't be moved to another trip.

Response `200`: `Post`. Errors: as in `POST`.

#### `DELETE /api/posts/:id`

Trip owner only. Permanently deletes the post and its media, including the S3 objects. Likes, saves, and comments on it go with it once those tables exist.

Response `204`. Errors: `403`, `404` as in `PATCH`.

#### `GET /api/trips/:id/posts`

Paginated `Post` list for the trip page, in trip order (`visitedOn`, then `createdAt`, oldest first).

Errors: `404` as in `GET /api/trips/:id`.

#### `GET /api/users/:userId/posts`

Paginated `Post` list for the Posts tab on a profile, newest first (`visitedOn`, then `createdAt`). Same visibility as `GET /api/users/:userId/trips`: other people only get posts in published trips, and the user also gets the posts in their own drafts.

Response `200`: `PaginatedResponse<PostResponse>` from shared-types:
```json
{ "items": [ Post ], "nextCursor": "..." | null }
```

Query: `?cursor=` (the `nextCursor` from the previous page) and `?limit=` (1 to 50, default 20).

Errors: `404` if the user doesn't exist, and `400` for a `limit` over 50 or an invalid cursor (malformed, or from another list such as another user's posts).

## Not in the MVP

Cut in DOC-1 (#33), and kept here so they don't get re-added by accident: trip and post visibility settings (`followers` / `private`), trip ratings, interest tags, tagging users in posts, several locations per post, posts without a trip, the `trip_items` join table, soft deletes, and unpublishing.

Grace's trip wireframes (#9) also have per-day titles and notes ("Day 3 · Beach day in Cascais"). DOC-1 doesn't include them, so they aren't in the schema. If we want them, that's a change to DOC-1 first, then a `trip_days` table here.

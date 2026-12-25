# Stories

Product rules: [`mvp-decisions.md`](../product/mvp-decisions.md#stories). Where the two disagree, that doc wins and this one should be fixed. Types: `apps/shared-types/src/stories.ts`. Model: `apps/api/prisma/models/story.prisma`.

## Overview

- A story is one photo, with optional text (up to 200 characters) and an optional location.
- Linking a trip is optional, and only one of your own **active** trips can be linked: a draft where today is between its start and end dates.
- Every story is in the stories bar for 24 hours. The server enforces this.
- **A story with a trip always stays on it**: after 24 hours it leaves the bar but stays on the trip page as a tile on its day. A story with no trip is deleted after 24 hours, with its S3 object. `keepOnTrip` is set exactly when `tripId` is; the client can't send it.
- The owner can delete a story at any time. Deleting a trip or an account deletes its stories.
- **Story date:** the day the story is from. With a trip, any day within the trip's dates; without one, always today. It only places a kept story on the trip page; expiry is still 24 hours after posting. A trip's dates can't be changed so that a story falls outside them.

## Data model

- A story has at most one of a pinned location or a custom name, and `keep_on_trip` requires a trip (both database checks).
- A dropped pin is deleted with its story by a trigger ([Dropped pins](locations.md#dropped-pins)); places from search are shared and never deleted.
- `s3_key` is unique, so deleting one story never removes another's photo.

### Timestamps

Every expiry check compares against the database's `now()`, never an app server's. Story create reads `now()` inside its transaction and sets `created_at` and `expires_at` from it, so a story lives exactly 24 hours. Columns are `timestamp without time zone` in UTC, which relies on the database time zone being UTC (the default for the Docker image and RDS).

### Deletion

Cascades remove rows, not S3 objects. Every delete that removes stories has to delete their objects too: story delete, the cleanup job, trip delete (`TripsService.remove()`), and account delete (everything under `users/{userId}/`).

## Visibility

- **Active** (`expires_at > now()`): public, even while its trip is a draft. It shows in the stories bar of its owner and their followers.
- **Expired and kept:** only on its trip's page, to whoever can see the trip (anyone without a block either way once published, and always the owner and collaborators).
- **Expired and not kept:** never returned.
- **The linked trip** (`trip` on a response): `{ id, title }` only when the viewer can see the trip, so a draft's title never leaves its members. `tripId` is always returned.

Reads filter on `expires_at` themselves, so a story disappears on time even if the cleanup job hasn't run.

## API

Every endpoint needs a signed-in user.

### `POST /api/stories`

- `s3Key` must be under your own `users/{userId}/stories/` prefix ([media uploads](media-uploads.md)) and not already used. The API doesn't check that the object exists.
- The trip row is locked during create, so the trip can't be published, deleted or re-dated between the check and the insert.
- `date` is the user's local date, used as "today" for the active-trip and `storyDate` checks. It must be within a day of the server's UTC date, which is the fallback.
- `400`: bad fields (including `keepOnTrip`), both location fields, a bad or reused key, unknown location, an inactive trip, or a `storyDate` outside the allowed days. `403`: a trip you can see but don't own. `404`: a trip you can't see.

### `DELETE /api/stories/:id`

Owner only; anyone else gets `404`. A failed S3 delete is logged and the request still succeeds.

### `GET /api/stories/feed`

The stories bar: you and the people you follow who have active stories, most recent first, each user's stories oldest first. Pages through users, not stories.

### `GET /api/trips/:id/stories`

Stories kept on the trip, expired or not, by `storyDate` then posting time. `404` if you can't see the trip.

## Cleanup job

`src/stories/cleanup.main.ts` runs, in order:

1. Deletes expired stories that aren't kept, then their S3 objects. Rows go first: an object with no row is harmless, while a row with no object is a broken image. `SKIP LOCKED` makes overlapping runs safe.
2. Deletes dropped pins over 24 hours old that no post or story uses (abandoned composers).
3. Finishes photo deletion for deleted accounts whose S3 delete failed (`pending_media_deletions`).
4. Keeps Google places' coordinates fresh within Google's 30-day limit ([locations.md](locations.md)).

### Running it

Locally: `npm run stories:cleanup:dev` in `apps/api` (without `S3_BUCKET_NAME` it deletes rows only). On staging, `infra/lib/api-stack.ts` runs it hourly as a one-off Fargate task from the API image ([deployment.md](../process/deployment.md)), so an expired object can outlive its story by up to an hour.

## Not in the MVP

- Video stories, and tracking who viewed a story. Seen rings are remembered on the device only (`apps/mobile/src/lib/story-seen.ts`), so a story opened on another phone still shows as unseen.
- Music on stories
- Checking that an uploaded object exists, and sweeping uploads that never became a story

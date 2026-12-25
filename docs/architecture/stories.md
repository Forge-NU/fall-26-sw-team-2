# Stories

Status: Built, in review
Issue: #23 (STORY-1)

## Overview

This doc covers the `stories` table, the story endpoints, and the job that deletes expired stories. The story composer (#24 STORY-2) and the stories bar and viewer (#25 STORY-3) build on it.

The product rules come from DOC-1 (#33): [`docs/product/mvp-decisions.md`](../product/mvp-decisions.md#stories), and the cross-feature data model is in [`data-model.md`](data-model.md#stories). If this doc disagrees with DOC-1, DOC-1 wins and this doc should be fixed.

The rules, in short:
- A story is one photo, with optional text (up to 200 characters) and an optional location.
- Linking a trip is optional, but only one of the user's **active** trips can be linked: a draft where today is between its start and end dates.
- Every story is visible to everyone for 24 hours. The server enforces this.
- **A story with a trip always stays on it** (#162 REB-5): it leaves the stories bar after 24 hours but stays on the trip page as a story tile on its day. A story with no trip is deleted after 24 hours, along with its S3 object. There's no "Add to trip" switch any more; `keepOnTrip` is set exactly when `tripId` is.
- The owner can delete a story at any time. Deleting a trip deletes its stories, and deleting an account deletes the user's stories.
- **Story date** (from the post-story wireframe; not in mvp-decisions.md yet): every story has the day it's from. With a trip, the user can pick any day within the trip's dates. Without a trip, it's always today. It only decides where a kept story sits on the trip page. Expiry is still 24 hours after posting.

Related work:
- #3 DB-1 / #56 TRIP-1: `trips`, and the active-trip and visibility rules (`trips/trip-rules.ts`).
- #38 MEDIA-1: the presigned upload that produces the S3 keys stories reference.
- #10 FOL-1 / #16: the `follows` table the stories bar is filtered by.
- #34 INF-1: the AWS setup for the cleanup schedule (see [Cleanup job](#cleanup-job)).

## Data model

### stories

Model: `apps/api/prisma/models/story.prisma`. Migration: `20261017050559_add_stories`.

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | UUID | No | `uuid()` | Primary key |
| `owner_id` | String | No | | FK → `User.id`, cascade |
| `trip_id` | UUID | Yes | | FK → `trips.id`, cascade. Only an active trip, checked by the API |
| `location_id` | UUID | Yes | | FK → `locations.id`, restrict. A place from search or a dropped pin |
| `custom_location_name` | VARCHAR(100) | Yes | | A name with no pin, as on posts |
| `s3_key` | String | No | | Unique. Under `users/{ownerId}/stories/` |
| `text` | VARCHAR(200) | Yes | | |
| `keep_on_trip` | Boolean | No | `false` | Set by the API exactly when `trip_id` is set (#162). Existing linked stories were backfilled to `true`. |
| `story_date` | Date | No | | The day the story is from. Set by the API (see [`POST /api/stories`](#post-apistories)) |
| `expires_at` | Timestamp | No | `now() + 24 hours` | |
| `created_at` | Timestamp | No | `now()` | |

Check constraints (raw SQL at the end of the migration):
- `stories_keep_on_trip_check`: `NOT keep_on_trip OR trip_id IS NOT NULL`. Only a story with a trip can be kept.
- `stories_location_check`: `location_id IS NULL OR custom_location_name IS NULL`. At most one kind of location.

Trigger `stories_delete_unused_custom_location`: after a story is deleted (by the owner, the cleanup job, or a cascade from its trip or owner), deletes its location if it's a dropped pin no post or story uses any more (#94 LOC-2, [Dropped pins](locations.md#dropped-pins)).

Indexes:
- `(owner_id, expires_at)`: active stories from the viewer and the users they follow, for the stories bar.
- `(trip_id, story_date, created_at)`: kept stories on a trip page, in order.
- `(expires_at)`: the cleanup job.
- `s3_key` unique: two stories can never share an object, so deleting one never removes another's photo.

#### Timestamps

Every expiry check compares against the database's clock (`now()`), never an app server's. Story create reads `now()` from the database inside its transaction, and sets `created_at` to it and `expires_at` to it plus 24 hours. That makes a story's lifetime exactly 24 hours. (Prisma would otherwise fill `created_at` from the app server's clock.) The `expires_at` default covers rows inserted directly, such as the seed.

Columns are `timestamp without time zone` in UTC, the same as the rest of the schema. That relies on the database time zone being UTC, which is the default for both the Docker image and RDS.

### Deletion

| Foreign key | On delete |
|---|---|
| `stories.owner_id` → `User` | Cascade |
| `stories.trip_id` → `trips` | Cascade (stories on a deleted trip are deleted, not unlinked) |
| `stories.location_id` → `locations` | Restrict. places from search are shared and never deleted. A dropped pin goes with its story (the trigger above). |

Cascades remove rows, not S3 objects. Every delete that removes stories has to delete their objects too:
- `DELETE /api/stories/:id` and the cleanup job do this.
- **Trip delete** (`TripsService.remove()`, #56) reads the trip's `stories.s3_key` values alongside its `post_media` keys before deleting, then deletes both sets of objects. This PR added that.
- **Account delete (#15):** deletes every S3 object under `users/{userId}/`, which includes story photos, before the rows cascade.

## Visibility

- **Active story** (`expires_at > now()`): public, including when its trip is still a draft. It shows in the stories bar of its owner and everyone who follows them.
- **Expired and kept:** visible only on its trip's page, to whoever can see the trip (`canViewTrip`: anyone without a block either way once the trip is published, and always the owner and collaborators).
- **Expired and not kept:** never returned. The cleanup job deletes it.
- **The linked trip** (`trip` on a `StoryResponse`, #25 STORY-3): `{ id, title }` only when the viewer can see the trip (`canViewTrip`). An active story's trip is always a draft, so followers get `null` until the trip is published, and a draft's title never leaves the owner. `tripId` is always returned. The stories viewer shows a link to the trip page only when `trip` is set.

Reads filter on `expires_at` themselves, so a story disappears on time even if the cleanup job hasn't run yet.

## API

Every endpoint needs a signed-in user (`ClerkAuthGuard`). Errors use NestJS's default shape, the same as the trip and post endpoints.

### Response shapes

TypeScript types in `apps/shared-types/src/stories.ts`.

```ts
type StoryResponse = {
  id: string;
  owner: UserSummary;            // { id, username, firstName, lastName, avatarUrl }
  tripId: string | null;
  trip: StoryTrip | null;        // { id, title }, only when the viewer can see the trip (see below)
  text: string | null;
  location: LocationResponse | null; // same type as posts (shared-types `locations.ts`)
  customLocationName: string | null;
  imageUrl: string;              // presigned S3 GET URL, valid for 1 hour
  keepOnTrip: boolean;
  storyDate: string;             // YYYY-MM-DD, the day the story is from
  expiresAt: string;             // ISO 8601
  createdAt: string;
};

type StoryTrip = { id: string; title: string };

type StoryGroup = { owner: UserSummary; stories: StoryResponse[] };

type StoriesFeedResponse = { items: StoryGroup[]; nextCursor: string | null };
type TripStoriesResponse = { items: StoryResponse[]; nextCursor: string | null };
```

### `POST /api/stories`

Creates a story. Returns `201` with a `StoryResponse`.

```json
{
  "s3Key": "users/user_123/stories/uuid.jpg",
  "tripId": "…",
  "text": "Pena Palace in the fog",
  "locationId": "…",
  "date": "2026-10-17",
  "storyDate": "2026-10-15"
}
```

- `s3Key` (required): has to start with `users/{userId}/stories/` (the key scheme from #38), and can't already belong to another story. The API doesn't check that the object exists yet.
- `tripId` (optional): has to be one of the user's active trips. The trip row is locked while the story is created, so the trip can't be published, deleted, or have its dates changed between the check and the insert.
- There's no `keepOnTrip` (#162): a story with a `tripId` always stays on its trip. Sending one is a `400`.
- `text` (optional): up to 200 characters, counted the way Postgres counts them. An empty string is stored as null.
- `locationId` or `customLocationName` (optional): at most one. `customLocationName` is 1 to 100 characters after trimming.
- `date` (optional): the user's local date (`YYYY-MM-DD`), used for "today" in the active-trip and `storyDate` checks. It has to be within a day of the server's UTC date. Without it, the server's UTC date is used.
- `storyDate` (optional, `YYYY-MM-DD`, defaults to today): the day the story is from. With a trip, any day within the trip's dates, including later days. Without a trip, it has to be today.

Errors:
- `400`: bad fields (including `keepOnTrip`), both location fields sent, a key outside the user's stories prefix or already in use, an unknown `locationId`, a trip that isn't active (published, or today outside its dates), or a `storyDate` outside the trip's dates (or not today, without a trip).
- `403`: someone else's published trip.
- `404`: a trip that doesn't exist, or someone else's draft trip.

### `DELETE /api/stories/:id`

Owner only. Deletes the story and its S3 object. Returns `204`. Anyone else gets `404`, the same as a story that doesn't exist. If the S3 delete fails, the failure is logged and the delete still succeeds.

### `GET /api/stories/feed`

The stories bar. Returns `StoriesFeedResponse`: the viewer and the users they follow who have active stories, the user with the most recent story first, each with their active stories oldest first (the order a viewer taps through them). The viewer's own stories are included and sorted the same way as everyone else's.

- Pages through users, not stories: `?limit=<1-50, default 20>&cursor=<nextCursor>`. The cursor is an opaque string. A cursor the API didn't produce returns `400`.

### `GET /api/trips/:id/stories`

Stories kept on a trip, including ones that have expired, ordered by `storyDate`, then by when they were posted. Returns `TripStoriesResponse`. Returns `404` if the trip doesn't exist or the viewer can't see it (someone else's draft). It uses the standard pagination: `?cursor=<story id>&limit=<1-50>`.

## Cleanup job

`StoriesCleanupService.deleteExpired()` (`src/stories/stories-cleanup.service.ts`) deletes stories where `expires_at <= now()` and `keep_on_trip` is false, then deletes their S3 objects:

1. Deletes up to 1,000 rows (the S3 `DeleteObjects` limit) with a single `DELETE … WHERE id IN (SELECT … FOR UPDATE SKIP LOCKED) RETURNING s3_key`.
2. Deletes those objects from S3. If that fails, it logs the keys and the row deletes stand. An object with no row is harmless, while a row with no object would be a broken image.
3. Repeats until a batch comes back short.

`SKIP LOCKED` means two runs at once never pick the same rows, so an overlapping schedule is safe.

The same run then calls `StoriesCleanupService.deleteUnusedPins()`, which deletes dropped pins (#94 LOC-2) over 24 hours old that no post or story uses, in batches of 1,000: each batch locks its pins with `FOR UPDATE SKIP LOCKED`, then deletes them in a second statement that checks again that nothing uses them, so a pin attached just before the lock is kept. These are pins from a composer that was abandoned. A pin on an expired story is already gone by then, deleted with the story by the trigger. Pins have no S3 objects.

Last, it calls `StoriesCleanupService.deletePendingMedia()`, which finishes deleting the photos of deleted accounts (#185). Account deletion records the user's `users/{id}/` prefix in `pending_media_deletions` in the same transaction that deletes their rows, then deletes the objects after it commits. If S3 still fails after a few retries, the row stays, and this deletes everything under the prefix and then the row. A prefix that fails again is logged and left for the next run.

### Running it

- **Locally:** `npm run stories:cleanup:dev` (reads `apps/api/.env`). Without `S3_BUCKET_NAME`, it deletes rows and logs that it skipped S3.
- **Built:** `npm run build`, then `npm run stories:cleanup` (`node dist/src/stories/cleanup.main.js`). This expects the environment variables to be set already, as they are in ECS.

The script starts only `PrismaModule`, `StorageModule`, and the cleanup service. It doesn't start the HTTP server or need Clerk.

### In AWS

`YujiStagingApi` (`infra/lib/api-stack.ts`) runs it hourly: an EventBridge Scheduler
schedule starts a Fargate task from the API image with the command
`node dist/src/stories/cleanup.main.js`, in the API's subnets and security group so it can
reach RDS. Its task role can only `s3:DeleteObject` under `users/*`. It writes
`Deleted N expired stories`, `Deleted N unused pins`, `Finished N of M media deletions`, and any S3 keys it failed to delete, to the
`YujiStagingApi-StoriesCleanupLogs` log group. See [deployment.md](../process/deployment.md).

Running hourly means a non-kept story's object can outlive the story by up to an hour. The story itself still disappears on time, because reads filter on `expires_at`.

## Seed data

`prisma/seed.ts` adds 4 stories, timed relative to when the seed runs:
- Alex: 2 stories on the active trip "Sintra and the coast", one kept (story date: yesterday, the trip's first day) and one not.
- Priya: 1 story with no trip, with a custom location.
- Maya: 1 story created **25 hours ago**, not kept (`00000000-0000-4000-c000-000000000004`). It never shows in the stories bar, and the cleanup job deletes it. Run the seed again to bring it back.

## Tests

- **Unit** (`npm test`, run in CI):
  - `stories.service.spec.ts`: trip linking (active, published, outside its dates, the user's local date, other users' trips), story date rules, keys, locations, delete, the follows filter, feed grouping and cursors, and trip-page visibility and order.
  - `trips.service.spec.ts`: trip delete also deletes its stories' S3 objects.
  - `stories-cleanup.service.spec.ts`: what gets deleted, batching, and stopping.
  - `create-story.dto.spec.ts`: field validation.
- **E2E** (`npm run test:e2e`, against the local Postgres from `docker compose up -d`; not run in CI yet) in `test/stories.e2e-spec.ts`:
  - **Acceptance criteria:** a story created 25 hours ago never appears in the stories bar; the cleanup job removes both the row and the S3 object; and linking a published trip, or one whose dates don't include today, is rejected.
  - **Also:** the check constraint, cascades from trip and user deletes, trip delete through the API removing story objects, story date rules, the stories bar showing only the viewer and the users they follow, kept stories on the trip page in story date order, delete permissions, and feed pagination.

## Not in the MVP

- Video stories, and tracking who viewed a story. The stories bar's seen (grey) rings (#27 FEED-2) are remembered on the device only (`lib/story-seen.ts`), so a story opened on another phone still shows as unseen.
- Music on stories (shown in the wireframe, planned for later)
- Checking that an uploaded object exists, and sweeping uploads that never became a story (#38)

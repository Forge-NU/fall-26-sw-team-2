# MVP Data Model

## Overview

How the tables connect and what happens on delete, across features. The product rules behind it are in [`mvp-decisions.md`](../product/mvp-decisions.md). The relationships and delete rules here override any feature doc that disagrees.

Columns, indexes and constraints are in `apps/api/prisma/models/` and the migrations.

## Conventions

- Prisma models live in `apps/api/prisma/models/`, one file per model.
- Columns are snake_case (`@map`), and JSON is camelCase.
- Primary keys are UUIDs, except `users.id`, which is the Clerk user ID (a string like `user_123`). Join tables are keyed by the pair they join.
- Every foreign key has an explicit `onDelete`. There are no soft deletes.
- We store S3 keys, never URLs. The API turns keys into URLs when it reads a row.
- Dates without a time are `DATE` columns and `YYYY-MM-DD` strings in JSON.
- Prisma can't express check constraints, so add them as raw SQL in the migration that creates the table.

## Relationships

```mermaid
erDiagram
    users ||--o{ follows : "follower"
    users ||--o{ follows : "following"
    users ||--o{ trips : owns
    trips ||--o{ posts : contains
    posts ||--|{ post_media : has
    locations |o--o{ posts : "tagged at"
    locations |o--o{ trips : "destination of"
    users ||--o{ stories : posts
    trips |o--o{ stories : "linked to"
    locations |o--o{ stories : "tagged at"
    users ||--o{ post_likes : likes
    posts ||--o{ post_likes : ""
    users ||--o{ post_saves : saves
    posts ||--o{ post_saves : ""
    users ||--o{ trip_saves : saves
    trips ||--o{ trip_saves : ""
    users ||--o{ comments : writes
    posts ||--o{ comments : ""
    comments |o--o{ comments : "reply to"
```

Shared-trip tables are in [`shared-trips.md`](shared-trips.md#data-model), and reports and blocks in [`moderation.md`](../process/moderation.md).

## Tables

Only the rules that cross features are here.

| Table | Details |
|---|---|
| `users` | [`authentication.md`](authentication.md) |
| `follows` | [`follower-system.md`](follower-system.md) |
| `trips`, `posts`, `post_media`, `locations` | [`itinerary-schema.md`](itinerary-schema.md), [`locations.md`](locations.md) |
| `comments` | [`comments.md`](comments.md) |
| `trip_members`, `trip_invites`, `notifications`, `place_saves`, `trip_bucket_items` | [`shared-trips.md`](shared-trips.md) |

### users

- Usernames are 4 to 30 letters, numbers or `_`, because they're copied to Clerk so people can sign in with them. They're stored lowercase, unique regardless of capitalization, and null until onboarding.
- `avatar_url` holds either the S3 key of an uploaded avatar or the Clerk image URL a profile starts with (`apps/api/src/common/avatar.ts`).

### posts

- There's no `author_id`: a post's author is always its trip's owner, so the two can't disagree.
- A custom name without a pin is stored on the post or story, not as a `locations` row, so shared places never belong to one user. Dropped pins are the exception: rows owned by one user.

### stories

See [`stories.md`](stories.md). A story links only to one of the user's active trips, and one with a trip stays on it after it expires.

### post_likes, post_saves, trip_saves

See [`likes-and-saves.md`](likes-and-saves.md). One like or save per user per thing, enforced by the primary key.

## Visibility

Visibility is decided by the trip. A trip and its posts are public once published. A draft is visible only to its owner and collaborators.

- A post can be seen when its trip can be seen.
- What you can't see returns 404, not 403, so we don't reveal that it exists. That includes liking, saving or commenting on it.
- Feed, map and search never show someone else's draft, even to collaborators. Only the owner can like, save or comment on a draft; collaborators can read its likes and comments. See [the two levels](shared-trips.md#visibility-rules-in-code).
- A story can be seen while `expires_at` is in the future. After that, only if it's kept on a trip the viewer can see.
- A block hides each person's content from the other, both ways ([`moderation.md`](../process/moderation.md)).

The rules live in `apps/api/src/trips/trip-rules.ts` and `apps/api/src/common/blocks.ts`. Use those helpers rather than rewriting them.

## Deletion

There are no soft deletes. Deleting a row deletes everything under it through `ON DELETE CASCADE`.

- Deleting a user deletes everything they own and everything they did on other people's content.
- Deleting a trip deletes its posts, stories (not unlinked), saves, and shared-trip rows. Deleting a post deletes its media, likes, saves and comments. Deleting a comment deletes its replies.
- The exception: a reply's @mention (`comments.reply_to_user_id`) and a pin's `created_by` are set null, since that user doesn't own the row. A trip's picked photo is also set null when the photo is deleted.
- References to `locations` are `RESTRICT`. Places from search are never deleted; a dropped pin is deleted by a trigger once its post or story stops using it.

### S3 objects

Cascades remove rows but not S3 objects, so every delete that removes media must delete its objects too:

1. In one transaction, read the keys that are about to go and delete the rows.
2. After it commits, delete the objects.

If step 2 fails, the failure is logged and the delete stays. An object without a row is harmless and can be swept later; a row without an object is a broken image.

Every upload is under `users/{userId}/` ([`media-uploads.md`](media-uploads.md#key-scheme)), so account deletion removes the whole prefix, including avatars and uploads that never made it into a post. It records the prefix in `pending_media_deletions` so the cleanup job can retry.

### Account deletion

`DELETE /api/me` and Clerk's `user.deleted` webhook share one path. The order and failure handling are in [`authentication.md`](authentication.md#delete-apime).

### Expired stories

A scheduled job deletes expired stories that aren't kept on a trip, then their S3 objects ([`stories.md`](stories.md#cleanup-job)).

# Shared Trips, Buckets, Saved Places and Notifications

Issue: #131 (COLLAB-1)
Product rules: [`mvp-decisions.md`](../product/mvp-decisions.md) (#129 DOC-3)
Unblocks: #133 COLLAB-2, #134 COLLAB-3, #132 NOTIF-1, #135 PLACE-1, #136 BUCKET-1, and the UI issues #137 NOTIF-2, #138 COLLAB-4, #139 PLACE-2, #140 BUCKET-2

This is the contract for the whole batch: the tables, who can do what, and every endpoint's request, response and errors. The types are in [`apps/shared-types/src/collaboration.ts`](../../apps/shared-types/src/collaboration.ts). Each backend issue builds its own endpoints against this; each UI issue builds against the mocks in `apps/mobile/src/api/` and flips them to `live: true` as the endpoints merge.

## Overview

- A trip has one **owner** (`trips.owner_id`, unchanged) and up to 9 **collaborators** (`trip_members`), 10 people in all. Pending invites count toward the cap.
- The owner **invites** people by username (`trip_invites`). The invitee accepts or declines from their **notifications** (`notifications`).
- Every trip has a **bucket** (`trip_bucket_items`): places the members want to go, not scheduled onto days. Members only.
- Anyone can **save places** to their own account (`place_saves`), privately, like saved trips and posts.
- Only places from search can be saved or added to a bucket. Custom locations belong to one post or story (#94 LOC-2), so PLACE-1 and BUCKET-1 reject `provider = 'custom'` with a 400.

## What's built where

| Part | Where | Status |
|---|---|---|
| Tables, migration, seed rows | `apps/api/prisma/models/`, `migrations/20261117133117_shared_trips` | This PR |
| `tripRole`, `MAX_TRIP_PEOPLE`, `MAX_BUCKET_PLACES` | `apps/api/src/trips/trip-rules.ts` | This PR |
| Notifications inbox: list, unread count, read-all | `apps/api/src/notifications/` | This PR (the main part of #132 NOTIF-1) |
| Invites: send, list, cancel, accept and decline | `apps/api/src/invites/` | Built (accept and decline in #131 COLLAB-1, the rest in #134 COLLAB-3) |
| Collaborators seeing drafts, `myRole`, members, leaving and the Planning list | `apps/api/src/trips/` | Built in #133 COLLAB-2 |
| The bucket and saved-in | `apps/api/src/bucket/` | Built in #136 BUCKET-1 |
| Everything else in [Endpoints](#endpoints) | | Mocked, built in the issue listed |

## Data Model

```mermaid
erDiagram
    User ||--o{ trips : owns
    trips ||--o{ trip_members : "has collaborators"
    User ||--o{ trip_members : joins
    trips ||--o{ trip_invites : has
    User ||--o{ trip_invites : "invites (inviter)"
    User ||--o{ trip_invites : "is invited (invitee)"
    User ||--o{ notifications : receives
    User ||--o{ notifications : "acts (actor)"
    trips |o--o{ notifications : about
    trip_invites |o--o{ notifications : about
    User ||--o{ place_saves : saves
    locations ||--o{ place_saves : "saved as"
    trips ||--o{ trip_bucket_items : "has bucket"
    locations ||--o{ trip_bucket_items : "is in"
    User ||--o{ trip_bucket_items : adds

    trip_members {
        uuid trip_id PK
        text user_id PK
        timestamp joined_at
    }
    trip_invites {
        uuid id PK
        uuid trip_id
        text inviter_id
        text invitee_id
        trip_invite_status status
        timestamp created_at
        timestamp responded_at "null while pending"
    }
    notifications {
        uuid id PK
        text recipient_id
        text actor_id
        notification_type type
        uuid trip_id "nullable"
        uuid invite_id "nullable"
        timestamp read_at "nullable"
        timestamp created_at
    }
    place_saves {
        text user_id PK
        uuid location_id PK
        timestamp created_at
    }
    trip_bucket_items {
        uuid id PK
        uuid trip_id
        uuid location_id
        text added_by_id
        varchar note "280, nullable"
        timestamp created_at
    }
```

### Tables

| Table | Keys and constraints | Indexes | Used by |
|---|---|---|---|
| `trip_members` | PK `(trip_id, user_id)`. Collaborators only; the owner isn't a row. | `(user_id, joined_at)` | Members list, `tripRole`, the Planning list |
| `trip_invites` | `status` is `trip_invite_status`: `pending`, `accepted`, `declined`, `cancelled`. Partial unique `(trip_id, invitee_id) WHERE status = 'pending'`. Checks: `inviter_id <> invitee_id`; `responded_at` is set exactly when status isn't `pending`. | `(trip_id, status)`, `(invitee_id)`, `(inviter_id)` | Pending invites and the people cap |
| `notifications` | `type` is `notification_type`: `trip_invite`, `trip_invite_accepted`. Checks: `recipient_id <> actor_id`; a `trip_invite` has `trip_id` and `invite_id`; a `trip_invite_accepted` has `trip_id`. | `(recipient_id, created_at, id)`, partial `(recipient_id) WHERE read_at IS NULL`, `(actor_id)`, `(trip_id)`, `(invite_id)` | The inbox and the unread badge |
| `place_saves` | PK `(user_id, location_id)` | `(user_id, created_at, location_id)`, `(location_id)` | The Saved tab's places, saved-in |
| `trip_bucket_items` | Unique `(trip_id, location_id)`. `note` up to 280 characters. | `(trip_id, created_at, id)`, `(added_by_id)`, `(location_id)` | The bucket, saved-in |

Notes:

- `notifications` is general on purpose. Later types (likes, comments, follows) add an enum value and reuse the table; `trip_id` and `invite_id` are nullable for them.
- Answered and cancelled invites stay, so the inbox can show what happened to each one. The partial unique index only covers pending invites, so the owner can invite someone again after they decline.
- The single-column indexes on `actor_id`, `inviter_id`, `added_by_id` and so on are there so deleting an account or trip doesn't scan these tables, and so the `RESTRICT` check is fast when LOC-2 deletes a custom pin.
- The partial indexes and the checks are raw SQL at the end of the migration, since Prisma can't express them. Each model file lists them in a comment.

### Deletion

Every foreign key to `User` and `trips` is `ON DELETE CASCADE`, and every foreign key to `locations` is `ON DELETE RESTRICT`, like posts. That gives #129 DOC-3's rules with no code: account deletion (`deleteUserRows`) already deletes the user row and lets cascades do the rest.

| Deleted | What goes with it |
|---|---|
| A trip | Its members, invites, bucket and notifications, for everyone |
| An account | Their memberships, invites (sent and received), notifications (received and caused), saved places, and the bucket places they added. Their own trips go too, with everything above, for every collaborator. |
| A collaborator leaving, or being removed | Only their `trip_members` row. The places they added stay in the bucket. |
| A location | Refused while it's saved or in a bucket. Only LOC-2's custom pins are ever deleted, and those can't be saved or added. |

`apps/api/test/collaboration.constraints.sql` checks all of this, plus the partial unique index and the checks. `test/constraints.e2e-spec.ts` runs it (and `follows.constraints.sql`) in CI.

## Permissions

`tripRole(prisma, tripId, viewerId)` in `trip-rules.ts` returns `'owner'`, `'collaborator'` or `null` (everyone else, or no such trip). Every check below starts there.

| Action | Owner | Collaborator | Everyone else |
|---|---|---|---|
| See the trip, including a draft's posts and stories | Yes | Yes, read-only | Only once published (today's rule) |
| Edit the trip's details, add or edit posts, publish, delete | Yes | No | No |
| Like, comment on or save the trip and its posts | Yes (today's rule) | Once published | Once published |
| See members | Yes | Yes | No |
| Invite, see pending invites, cancel an invite | Yes | No | No |
| Remove a collaborator | Yes | Only themselves (leaving) | No |
| Leave the trip | No | Yes | |
| See the trip in search, the map and the feed | Yes (today's rule) | Once published | Once published |
| See the bucket | Yes | Yes | No, before or after publishing |
| Add a place to the bucket | Yes | Yes | No |
| Edit a bucket place's note | Places they added | Places they added | No |
| Remove a bucket place | Any place | Places they added | No |
| Answer an invite | | | Only its invitee |

### Visibility rules in code (#133 COLLAB-2)

`trip-rules.ts` has two levels, and every service uses one of them:

| Rule | Who passes | Used by |
|---|---|---|
| `visibleTripWhere` / `canViewTrip` | Published trips, and every trip you own or are a collaborator on | The trip page: `GET /api/trips/:id`, `/posts`, `/stories`, `GET /api/posts/:id`, a profile's trips and posts, the Saved tab's guard, a story's trip |
| `publishedOrOwnTripWhere` / `isPublishedOrOwnTrip` | Published trips, and every trip you own | Search, likes, comments and saves. The feed (#157) should use it too. Place ratings (`location-ratings.ts`) only count published trips, in SQL. |

`canViewTrip` needs the viewer's membership loaded with the trip: select `members: viewerMembership(viewerId)`, which is at most one row. `roleOnTrip` reads `myRole` off the same row, so a trip page costs no extra query. It also needs `owner: { select: ownerBlocks(viewerId) }`: a block either way hides a published trip from anyone who isn't on it, and `assertCanEngage` refuses likes and saves across a block even from a collaborator. Liking, commenting and saving call `assertCanEngage`, which is a 404 for a trip you can't see and a 403 for a draft you're a collaborator on. Reading a post's comments, replies and likers only calls `assertCanSee` (404 if you can't see it), so collaborators can read what the owner left on their own draft.

Errors follow the API's usual rule: something you can't see is a 404, the same as something that doesn't exist. Something you can see but can't change is a 403. So a collaborator gets 403 for editing, publishing or deleting the trip, adding, editing or deleting its posts, and liking, commenting on or saving it while it's a draft; a stranger gets 404 for all of those on a draft. Members are the exception: anyone who isn't on the trip gets 404 for them, even once it's published, so the list doesn't leak.

## Endpoints

All need a signed-in user. Errors use the [standard shape](api-conventions.md#error-response-shape); every endpoint can also return 400 for a body that fails validation or a malformed id. "Paginated" means `?cursor=&limit=` (1-50, default 20) and a `PaginatedResponse<T>`, using the [API-2 cursor helper](api-conventions.md#cursor-based-pagination) (#90); an invalid cursor is a 400. Members and invites are capped at `MAX_TRIP_PEOPLE`, so they come back whole as `{ items }`.

| Endpoint | Built in |
|---|---|
| `GET /api/trips/:id/members`, `DELETE /api/trips/:id/members/:userId`, `GET /api/me/trips/planning` | #133 COLLAB-2 |
| `POST /api/trips/:id/invites`, `GET /api/trips/:id/invites`, `DELETE /api/invites/:id` | #134 COLLAB-3 (built) |
| `POST /api/invites/:id/accept`, `POST /api/invites/:id/decline` | #131 COLLAB-1, for #134 COLLAB-3 (built) |
| `GET /api/me/notifications`, `GET /api/me/notifications/unread-count`, `POST /api/me/notifications/read-all` | This PR, for #132 NOTIF-1 |
| `POST /api/locations/:id/save`, `DELETE /api/locations/:id/save`, `GET /api/me/saved/places` | #135 PLACE-1 |
| `GET /api/trips/:id/bucket`, `POST /api/trips/:id/bucket`, `PATCH /api/bucket-items/:id`, `DELETE /api/bucket-items/:id`, `GET /api/locations/:id/saved-in` | #136 BUCKET-1 |

### Members and the Planning list (#133 COLLAB-2)

**`GET /api/trips/:id/members`** → 200 `TripMembersResponse`
The owner first (`joinedAt` is when they created the trip), then collaborators by `joinedAt`. Members only.
- 404 no such trip, or you're not on it (even if it's published)

**`DELETE /api/trips/:id/members/:userId`** → 204
The owner removes a collaborator, or a collaborator passes their own id to leave. They lose access on their next request. The places they added stay in the bucket. No notification. Removing someone who isn't a collaborator is a no-op 204.
- 400 the owner tries to remove themselves (they can't leave their own trip)
- 403 a collaborator tries to remove someone else
- 404 no such trip, or you're not on it

**`GET /api/me/trips/planning`** → 200 paginated `PlanningTripResponse`
Trips you own or joined, drafts and published, by `startDate` then `id`, newest first. Each is a `TripResponse` plus `myRole`, `memberCount` (everyone, counting the owner) and `bucketCount`. Joined trips don't show on your profile's trips, though a collaborator sees the owner's draft there when they visit the owner's profile.

Blocking someone also takes one of the two off every trip they share, without a notification: see [moderation.md](../process/moderation.md#what-the-app-does-on-its-own).

### Invites (#134 COLLAB-3, built)

**`POST /api/trips/:id/invites`** body `CreateTripInviteRequest` `{ username }` → 201 `TripInviteResponse` (built)
Owner only. Anyone can be invited; following isn't required. The username is matched case-insensitively. Creates a `trip_invite` notification for the invitee. Takes a lock on the trip so two invites can't both pass the cap.
- 400 inviting yourself
- 403 you're a collaborator, or it's a published trip you're not on
- 404 no such trip, one you can't see, no user with that username, or a block either way between them and anyone on the trip or invited to it
- 409 they're already on the trip, already have a pending invite, or the trip has `MAX_TRIP_PEOPLE` people counting pending invites

**`GET /api/trips/:id/invites`** → 200 `TripInvitesResponse` (built)
The trip's pending invites, newest first. Owner only.
- 403 you're a collaborator, or it's a published trip you're not on
- 404 no such trip, or one you can't see

**`DELETE /api/invites/:id`** → 200 `TripInviteResponse` with `status: 'cancelled'` (built)
The owner cancels a pending invite. The invitee's notification stays and shows it as cancelled, and is marked read so it drops out of their unread count.
- 403 you're the invitee and it's still pending (decline instead)
- 404 no such invite, or one that isn't yours to see
- 409 it isn't pending anymore

**`POST /api/invites/:id/accept`** → 200 `TripInviteResponse` with `status: 'accepted'` (built)
The invitee joins as a collaborator, the owner gets a `trip_invite_accepted` notification, and the invite's own notification is marked read. Pending invites already count toward the cap, so accepting can't go over it. The status change is one conditional update, so answering twice, or racing the owner cancelling, can't both succeed.
- 404 no such invite, someone else's (the owner can't answer for the invitee), or a block either way between you and anyone on the trip
- 409 it isn't pending anymore

**`POST /api/invites/:id/decline`** → 200 `TripInviteResponse` with `status: 'declined'` (built)
Sends nothing to the owner, who can invite the same person again. Marks the invite's notification read.
- 404 and 409 as for accept

### Notifications (#132 NOTIF-1, built)

**`GET /api/me/notifications`** → 200 paginated `NotificationResponse`
Your notifications, newest first (`created_at`, then `id`). Each has the `actor`, a `trip` summary (`id`, `title`, `startDate`, `endDate`, and `canOpen`: whether you own it, are on it or it's published, so an old accepted invite stops opening a draft you've left) and, for `trip_invite`, the invite's current `{ id, status }`, so an invite answered or cancelled elsewhere never offers Accept again. An invitee sees a draft's title and dates this way, which is intended.

**`GET /api/me/notifications/unread-count`** → 200 `UnreadCountResponse` `{ count }`
Uses the partial index, so it stays cheap as the inbox grows.

**`POST /api/me/notifications/read-all`** → 204
Marks everything read. The app calls it when the inbox opens.

### Saved places (#135 PLACE-1, built)

**`POST /api/locations/:id/save`** → 200 `PlaceSaveStatusResponse` `{ saved: true }`
**`DELETE /api/locations/:id/save`** → 200 `PlaceSaveStatusResponse` `{ saved: false }`
Both idempotent. Place saves are private, so there's no count.
- 400 `custom_location` for a custom location, on save or unsave
- 404 no such location

**`GET /api/me/saved/places`** → 200 paginated `SavedPlaceResponse` `{ location, savedAt }`
Newest save first (`created_at`, then `location_id`, both descending), using API-2 cursors scoped to the signed-in user. Each item uses the shared location response, including coordinates, category and rating; there is no public save count. The user comes from authentication, not a request parameter. Saving an already saved place keeps the original `savedAt`; unsaving and saving again creates a new timestamp. Saves live in the database and survive app reloads and signing out. Invalid UUIDs, cursors and pagination parameters return 400.

### Buckets (#136 BUCKET-1)

Built in `apps/api/src/bucket/`. Everyone who isn't on the trip gets 404, drafts and published trips alike, like the members list, so a bucket never leaks. Each item's `location` has `savedByMe: true` (it's in a bucket of a trip you're on) and `area`, the neighbourhood or street it's in, for the row's second line.

**`GET /api/trips/:id/bucket`** → 200 paginated `BucketItemResponse`
Newest first (`created_at`, then `id`). Members only, before and after publishing.
- 404 no such trip, or you're not on it

**`POST /api/trips/:id/bucket`** body `CreateBucketItemRequest` `{ locationId, note? }` → 201 `BucketItemResponse`
Any member. `locationId` is a place from search from `POST /api/locations/resolve`. The note is trimmed, and an empty one is stored as no note. Adding a place that's already in the bucket returns the existing item with 200, unchanged (its note and who added it stay). Takes a lock on the trip so two adds can't both pass the cap or both insert the same place.
- 400 `custom_location` for a dropped pin, or a note over 280 characters
- 404 no such trip, or you're not on it
- 404 no such location
- 409 `bucket_full`: the bucket has `MAX_BUCKET_PLACES` (a place already in it still returns 200)

**`PATCH /api/bucket-items/:id`** body `UpdateBucketItemRequest` `{ note }` → 200 `BucketItemResponse`
Only on places you added, the owner included. `null` or an empty note clears it.
- 400 no `note` field, or a note over 280 characters
- 403 you're on the trip but didn't add it
- 404 no such item, or one on a trip you're not on

**`DELETE /api/bucket-items/:id`** → 204
Places you added, or any place if you own the trip. A no-op 204 if the item is already gone.
- 403 a collaborator removing someone else's place
- 404 an item on a trip you're not on

**`GET /api/locations/:id/saved-in`** → 200 `PlaceSavedInResponse` `{ savedByMe, trips: [{ id, title, inBucket }] }`
For the save sheet: whether you saved the place (`place_saves` only), and every trip on your Planning list, in its order, with whether the place is in that trip's bucket. Not paginated.
- 404 no such location

### `TripResponse.myRole`

`TripResponse` has an optional `myRole: 'owner' | 'collaborator' | null`. Since #133 COLLAB-2 every endpoint that returns a `TripResponse` sets it: the trip page, profiles, the Saved tab, active trips, search and the Planning list. It stays optional in the type so shapes that embed a trip don't have to send it.

## Mocks

Each UI issue edits its own file when it switches to `live: true`:

| File | Endpoints | Live |
|---|---|---|
| `apps/mobile/src/api/collaboration.ts` | Members, leaving and removing, the Planning list, sending, listing and cancelling invites | Yes (#133 COLLAB-2, #134 COLLAB-3) |
| `apps/mobile/src/api/notifications.ts` (from #144 NOTIF-2) | The inbox, unread count, read-all, accept and decline | Yes |
| `apps/mobile/src/api/places.ts` | Saving and unsaving places, saved places | No |
| `apps/mobile/src/api/bucket.ts` | The bucket, adding, editing and removing places, saved-in | Yes (#136 BUCKET-1) |

The mocks follow the rules above, including the errors, so the UI's error states can be built before the endpoints exist. `scripts/collaboration.test.mjs` checks them.

### The Bucket and the Planning list (#140 BUCKET-2)

- **Bucket** (`components/trips/trip-bucket.tsx`): the trip page's Bucket side, for the owner and collaborators only (`myRole` set). The trip page opens on it when the trip has no posts, or with `?tab=bucket`. Rows show the place's `area` (`lib/places/area.ts`), not the address, and tapping one opens its sheet on the Maps tab.
  - You can tap your own note to edit it, or tap "Add a note" on your own place to add one (`edit-note-sheet.tsx`).
  - You can swipe a row left to remove it (`components/ui/swipe-row.tsx`): your own places, or any place if you're the owner.
  - Both changes show at once and revert, with an error toast, if they fail (`hooks/use-bucket.ts`, `lib/bucket.ts`).
  - At `MAX_BUCKET_PLACES` the Bucket shows "This bucket is full", counted from the Planning list's `bucketCount`, and adding from the Save sheet says the same.
  - Until #136 is live, the Bucket only loads in mock mode, and otherwise shows as empty, as the Save sheet hides its trips.
- **Planning list** (`components/saved/saved-view.tsx`, `planning-trip-row.tsx`): Saved > Trips lists your Planning trips above your saved trips. Each row shows its dates, its bucket size, whose trip it is if you joined it, and its members' faces (from each trip's members list). Tapping a row opens the trip on the Bucket.
- **Locations**: `LocationResponse.area` is optional until #136 adds it.

### Viewer save state on locations (#135)

Locations in post, trip and search responses include `savedByMe`: true if the place is in the viewer's My Places or a Bucket of a trip they own or have joined. Pending invitations do not count. Custom pins return false. This describes the place's save state, separate from saving a post or trip.

Undo in Saved > Places calls `POST /api/locations/:id/save` again.
Removing a personal save leaves Bucket entries unchanged, so `savedByMe` can remain true.

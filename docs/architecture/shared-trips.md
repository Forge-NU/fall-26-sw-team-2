# Shared Trips, Buckets, Saved Places and Notifications

Product rules: [`mvp-decisions.md`](../product/mvp-decisions.md#shared-trips). Types: [`collaboration.ts`](../../apps/shared-types/src/collaboration.ts). Schema: `apps/api/prisma/models/`. Mobile clients: `apps/mobile/src/api/` (`collaboration.ts`, `notifications.ts`, `places.ts`, `bucket.ts`); their mocks follow the same rules and are checked by `apps/mobile/scripts/collaboration.test.mjs`.

## Overview

- A trip has one **owner** (`trips.owner_id`) and collaborators (`trip_members`; the owner is not a row), `MAX_TRIP_PEOPLE` (10) people in all. Pending invites count toward the cap.
- The owner **invites** people by username. The invitee accepts or declines from their **notifications**.
- Every trip has a **bucket**: places the members want to go, not scheduled onto days. Members only, at most `MAX_BUCKET_PLACES`.
- Anyone can **save places** to their own account, privately.
- Only places from search can be saved or added to a bucket. A dropped pin belongs to one post or story ([Dropped pins](locations.md#dropped-pins)), so both reject `provider = 'custom'` with a 400 `custom_location`.

## Data Model

- `notifications` is general on purpose: later types (likes, comments, follows) add an enum value and reuse the table, so `trip_id` and `invite_id` are nullable.
- Answered and cancelled invites stay, so the inbox can show what happened to each. Only one invite per person and trip can be pending, so the owner can invite again after a decline.
- A pending invite has no `responded_at`; every other status has one (a database check).

### Deletion

Foreign keys to `User` and `trips` cascade; foreign keys to `locations` restrict. So account deletion needs no code of its own for these tables.

| Deleted | What goes with it |
|---|---|
| A trip | Its members, invites, bucket and notifications, for everyone |
| An account | Their memberships, invites (sent and received), notifications (received and caused), saved places, and the bucket places they added. Their own trips go too, with everything above, for every collaborator. |
| A collaborator leaving, or being removed | Only their `trip_members` row. The places they added stay in the bucket. |
| A location | Refused while it's saved or in a bucket. Only dropped pins are ever deleted, and those can't be saved or added. |

`apps/api/test/collaboration.constraints.sql` checks these, run by `test/constraints.e2e-spec.ts`.

## Permissions

`tripRole` in `apps/api/src/trips/trip-rules.ts` returns `'owner'`, `'collaborator'` or `null`. Every check below starts there.

| Action | Owner | Collaborator | Everyone else |
|---|---|---|---|
| See the trip, including a draft's posts and stories | Yes | Yes, read-only | Only once published |
| Edit the trip's details, add or edit posts, publish, delete | Yes | No | No |
| Like, comment on or save the trip and its posts | Yes | Once published | Once published |
| See members | Yes | Yes | No |
| Invite, see pending invites, cancel an invite | Yes | No | No |
| Remove a collaborator | Yes | Only themselves (leaving) | No |
| Leave the trip | No | Yes | |
| See the trip in search, the map and the feed | Yes | Once published | Once published |
| See the bucket | Yes | Yes | No, before or after publishing |
| Add a place to the bucket | Yes | Yes | No |
| Edit a bucket place's note | Places they added | Places they added | No |
| Remove a bucket place | Any place | Places they added | No |
| Answer an invite | | | Only its invitee |

Blocking someone takes one of the two off every trip they share and cancels the pending invite that goes with it. Inviting or joining across a block with anyone on the trip is a 404 ([moderation.md](../process/moderation.md)).

### Visibility rules in code

`trip-rules.ts` has two levels, and every service uses one of them:

| Rule | Who passes | Used by |
|---|---|---|
| `visibleTripWhere` / `canViewTrip` | Published trips, and every trip you own or collaborate on | The trip page (trip, posts, stories), a post, a profile's trips and posts, the Saved tab, a story's trip |
| `publishedOrOwnTripWhere` / `isPublishedOrOwnTrip` | Published trips, and every trip you own | Search, the map, the feed, likes, comments and saves. Place ratings only count published trips. |

- Liking, commenting and saving use `assertCanEngage`: 404 for a trip you can't see, 403 for a draft you collaborate on. Reading comments, replies and likers only uses `assertCanSee`, so collaborators can read what the owner left on their own draft.
- Something you can't see is a 404, the same as something that doesn't exist. Something you can see but can't change is a 403. Members and buckets are the exception: anyone not on the trip gets 404, even once it's published, so they don't leak.
- To avoid an extra query, load the viewer's membership and the owner's blocks with the trip (`viewerMembership`, `ownerBlocks`). A block either way hides a published trip from anyone not on it, and `assertCanEngage` refuses likes and saves across a block.

## Endpoints

All need a signed-in user. Errors and pagination follow [API conventions](api-conventions.md). Request and response types are in `collaboration.ts`.

### Members and the Planning list

| Endpoint | Who | Behavior and errors |
|---|---|---|
| `GET /api/trips/:id/members` | Members | Owner first (`joinedAt` is when they created the trip), then collaborators by join date. 404 if you're not on it. |
| `DELETE /api/trips/:id/members/:userId` | Owner removes; a collaborator passes their own id to leave | Access ends on the next request; no notification. No-op 204 if they aren't a collaborator. 400 the owner removing themselves, 403 a collaborator removing someone else. |
| `GET /api/me/trips/planning` | You | Trips you own or joined, drafts and published, latest `startDate` first. Joined trips don't show among your profile's trips, though a collaborator sees the owner's draft on the owner's profile. |

### Invites

| Endpoint | Who | Behavior and errors |
|---|---|---|
| `POST /api/trips/:id/invites` | Owner | By username, case-insensitive; following isn't required. Sends a `trip_invite` notification. Locks the trip so two invites can't both pass the cap. 400 yourself, 404 no such user or blocked, 409 already on the trip, already pending, or full counting pending invites. |
| `GET /api/trips/:id/invites` | Owner | Pending invites, newest first. |
| `DELETE /api/invites/:id` | Owner | Cancels a pending invite. The invitee's notification stays, shows it as cancelled and is marked read. 403 you're the invitee (decline instead), 409 no longer pending. |
| `POST /api/invites/:id/accept` | Invitee | Joins the trip, notifies the owner (`trip_invite_accepted`), marks the invite notification read. 404 for anyone else (the owner can't answer), 409 no longer pending, including a race with a cancel. |
| `POST /api/invites/:id/decline` | Invitee | Sends nothing to the owner. Same errors as accept. |

### Notifications

| Endpoint | Behavior |
|---|---|
| `GET /api/me/notifications` | Yours only, newest first, leaving out anyone blocked either way. Each carries the invite's current status, so an invite answered or cancelled elsewhere never offers Accept again, and `canOpen`, so an old accepted invite stops opening a draft you've left. An invitee sees a draft's title and dates this way, which is intended. |
| `GET /api/me/notifications/unread-count` | Backed by a partial index on unread rows. |
| `POST /api/me/notifications/read-all` | The app calls it when the inbox opens. |

You're never notified about your own action.

### Saved places

| Endpoint | Behavior and errors |
|---|---|
| `POST` / `DELETE /api/locations/:id/save` | Idempotent. Private, so there's no count. 400 `custom_location`, 404 no such location. |
| `GET /api/me/saved/places` | Yours, newest save first. Saving again keeps the original `savedAt`; unsaving then saving makes a new one. |

### Buckets

| Endpoint | Who | Behavior and errors |
|---|---|---|
| `GET /api/trips/:id/bucket` | Members | Newest first. |
| `POST /api/trips/:id/bucket` | Members | `locationId` from `POST /api/locations/resolve`. A place already there returns the existing item with 200, unchanged. Locks the trip so two adds can't both pass the cap. 409 `bucket_full`. |
| `PATCH /api/bucket-items/:id` | Whoever added it | `null` or an empty note clears it. |
| `DELETE /api/bucket-items/:id` | Whoever added it, or the owner | No-op 204 if already gone. |
| `GET /api/locations/:id/saved-in` | You | For the save sheet: `savedByMe` (your own saves only) and every Planning trip with whether the place is in its bucket. Not paginated. |

Bucket endpoints return 404 to anyone not on the trip.

## Viewer save state on locations

`savedByMe` on a location is true if the place is in your saved places or in the bucket of a trip you own or joined. Pending invites don't count, and dropped pins are always false. It describes the place, not saving a post or trip. So removing a personal save leaves bucket entries alone, and `savedByMe` can stay true.

## Mobile

The trip page's Bucket side (`components/trips/trip-bucket.tsx`) shows only to the owner and collaborators; `lib/trip-page.ts` decides when the page opens on it. Note edits and removals show at once and revert with an error toast if they fail (`hooks/use-bucket.ts`). Saved > Trips lists your Planning trips above your saved trips (`components/saved/saved-view.tsx`).

# Follower System

Follows are directional: A following B doesn't mean B follows A. A user's Friends [feed](feed.md) comes from who they follow.

Schema: `apps/api/prisma/models/follow.prisma`. Code: `apps/api/src/follows/`. Types: `apps/shared-types/src/follows.ts`.

## Rules

- One follow per pair, and you can't follow yourself (the API rejects it and a database check backs it up).
- Deleting an account removes its follows in both directions.
- Blocking removes follows in both directions, and neither person can follow the other while the block stands ([`blocks.ts`](../../apps/api/src/common/blocks.ts)).
- The follower is always the signed-in user, never an ID from the client.

## Endpoints

All need a Clerk session. `:userId` is the Clerk ID, and an unknown one is 404.

| Endpoint | Notes |
|---|---|
| `POST /api/users/:userId/follow` | Idempotent: repeats are also 201 and return the existing row unchanged. 400 for yourself, 404 when blocked either way. |
| `DELETE /api/users/:userId/follow` | Idempotent, 204. |
| `GET /api/users/:userId/followers` | [Paginated](api-conventions.md#cursor-based-pagination), ordered by user ID. `isFollowing` is whether the viewer follows the person in that row. People blocked either way are left out. |
| `GET /api/users/:userId/following` | Same as followers. |
| `GET /api/users/:userId/follow-status` | `{ isFollowing }` for the viewer. |

Profile responses (`GET /api/me`, `/api/users/id/:id`, `/api/users/:username`) include `followerCount` and `followingCount`.

## Opening a profile from a name or face

Every name and face in the app opens that person's profile through `useOpenProfile()` (`apps/mobile/src/hooks/use-open-profile.ts`). Your own switches to the My Profile tab; anyone else's pushes on top, so Back returns to where you were. `profileRoute` (`lib/profile-route.ts`) holds that rule so the node tests can check it.

- Sheets and the story viewer close first.
- On a notification, only the avatar and name open the profile; the rest of the row opens the trip, and VoiceOver gets an "Open profile" action.
- The map place sheet's "People who logged this" rows are the exception: they open that person's trip (frame MAP-03b).

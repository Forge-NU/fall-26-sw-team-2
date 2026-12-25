# Likes and Saves

Product rules: [`mvp-decisions.md`](../product/mvp-decisions.md#likes)

## Overview

- **Likes** are on posts. One like per user per post. Anyone who can see a post can see its like count and who liked it.
- **Saves** cover whole trips and individual posts. They show in your Saved tab, and only you can see what you've saved. Saved places are in [`shared-trips.md`](shared-trips.md).
- Liking, unliking, saving and unsaving are all idempotent.

## Data Model

`post_likes`, `post_saves` and `trip_saves` (models in `apps/api/prisma/models/`) are keyed by `(user, thing)`, so "one per user" holds even when two requests race. All foreign keys cascade ([Deletion](data-model.md#deletion)).

### Writes

- Like and save use `INSERT ... ON CONFLICT DO NOTHING` (Prisma's `createMany` with `skipDuplicates`), so a repeat, or two at once, leaves one row and succeeds.
- Unlike and unsave delete by the key without checking that the row exists.
- If the post or trip is deleted between the visibility check and the insert, the foreign key error is returned as 404.

## Visibility

These follow [the trip's visibility](data-model.md#visibility).

- Liking, saving, or listing the likes of something you can't see returns 404, the same as reading it.
- On a draft, only the owner can like and save. A collaborator gets 403 for liking, unliking, saving or unsaving, but can list the likes. Responses carry `canInteract` so the app can hide the buttons.
- The saved lists only return the caller's own saves. They're under `/api/me`, with no route that takes another user's ID, and a cursor from someone else's list returns 400.
- The saved lists also filter on visibility, so a save disappears if you can no longer see the item.

## API Contracts

All endpoints are under `/api` and need a Clerk session. Errors and cursor pagination are in [`api-conventions.md`](api-conventions.md). Types are in `apps/shared-types/src/content.ts`, which also defines the counts and flags on `PostResponse` and `TripResponse`.

| Endpoint | Behavior |
|---|---|
| `POST`, `DELETE /api/posts/:id/like` | Returns the new count so the app can correct an optimistic update |
| `GET /api/posts/:id/likes` | Who liked it, newest first, with `isFollowing` for a follow button. Paginated |
| `POST`, `DELETE /api/trips/:id/save` and `/api/posts/:id/save` | Returns the new save count |
| `GET /api/me/saved/trips`, `GET /api/me/saved/posts` | Your saves, most recently saved first. Paginated |

## Mobile

- `apps/mobile/src/api/engagement.ts` has the endpoints, with mocks for `EXPO_PUBLIC_API_MOCKS=all`.
- `components/content/engagement-stats.ts`: `postStats(post)` builds the like, comment and save buttons. Use it to add them to another screen.
- `lib/engagement.ts`: each tap updates every cached query that holds the post or trip straight away, and goes back with an error toast if the request fails. A 404 says the item is no longer available and refetches the lists it was in. A like also refetches the feed, whose cards sum their trip's likes.
- `lib/toggle-sync.ts`: one request at a time per like or save. Taps made while one is out only change the screen, and another request is sent only if the result doesn't match, so a double tap ends on the right value.
- Unsaving in the Saved tab leaves the item on screen so you can save it again. It drops off when you next open the tab or pull to refresh.
- The likes list (`app/posts/[id]/likes.tsx`) is on the root stack so any tab can push it.

## Not in the MVP

- Notifications for likes.
- Showing who saved something. Only counts are returned.

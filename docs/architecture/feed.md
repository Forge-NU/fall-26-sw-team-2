# Feed

Product rules: [`mvp-decisions.md`](../product/mvp-decisions.md#feed-and-navigation). Code: `apps/api/src/feed/`. Types: `apps/shared-types/src/feed.ts`.

## Overview

- **Friends** is the only feed in the MVP: published trips owned by people you follow, newest publish first. A local and a For You feed are post-MVP.
- Each trip appears once, when it's published. Posts added later show on its card but don't move it back to the top.
- Drafts and their posts never appear.
- Trips the people you follow only collaborate on aren't included: joined trips don't show on a profile either ([`shared-trips.md`](shared-trips.md)), and who's on a trip is only visible to its members.
- Each item has everything a trip card needs, so the app makes no extra requests per card.

## Endpoint

`GET /api/feed?type=friends|local&cursor=&limit=` returns `FeedResponse`. Needs a Clerk session.

- `type` defaults to `friends`. `local` always returns an empty page. Anything else is 400.
- [Cursor pagination](api-conventions.md#cursor-based-pagination). Another user's cursor is 400 `Invalid cursor`.
- Following nobody, or nothing published, is an empty page, not an error.

The card design is [FEED-01a](https://www.figma.com/design/lhTYsgTRqh6Rhh2kBBCdvZ?node-id=47-1320). `likeCount` is the likes on all the trip's posts, and the heart isn't tappable. `wheelPosts` isn't every post: it's the first 5 with a photo in trip order (video-only posts are skipped). `trip.postCount` is the real total, and the trip page pages through `GET /api/trips/:id/posts`.

## Ordering and Pagination

The order is `(published_at DESC, id DESC)`, and `published_at` is set once, at publish.

- A trip published while someone is scrolling sorts above the cursor, so nothing repeats or is skipped. It shows on the next refresh.
- New posts don't move trips.
- Unfollowing mid-scroll removes that person's trips from later pages.

## Implementation

`FeedRankingService` picks a page of trip ids and `FeedService` builds the cards in that order, with a fixed number of queries however many cards there are (batched loads in `TripsService` and `PostsService`; only the photos sent are signed). A trip deleted between ranking and loading is dropped instead of failing the page.

### Swapping the ranking

A ranking extends `FeedRankingService` and is bound in `feed.module.ts`; the controller, `FeedService` and the response don't change. `findManyForViewer` only checks that the viewer can see a trip, not that they follow its owner, so **keeping the Friends feed to follows is the ranking's job**, as is returning only published trips. It should page with `common/pagination.ts`.

## Tests

`apps/api/src/feed/feed.service.spec.ts` and `apps/api/test/feed.e2e-spec.ts`. Seeded follows and trips are in `apps/api/prisma/seed.ts`.

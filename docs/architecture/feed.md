# Feed

Issue: #26 (FEED-1)
Product rules: [`mvp-decisions.md`](../product/mvp-decisions.md#feed-and-navigation) (#33 DOC-1)
Unblocks: #27 (FEED-2, feed screen)
Post-MVP: the algorithmic feed (#5) and FYP (#118 FEED-3, #59)

## Overview

- **Friends** is the only feed in the MVP: published trips owned by people you follow, newest publish first.
- Each trip appears once, as a trip card, when it's published. Posts added after publishing show on its card but don't move the trip back to the top.
- Drafts and their posts never appear.
- Trips the people you follow only collaborate on aren't included. Joined trips don't show on a profile either ([`shared-trips.md`](shared-trips.md)), and who's on a trip is only visible to its members.
- Each feed item has everything a trip card needs, so the app makes no extra requests per card.
- The ranking lives behind one interface, so an algorithmic version can replace the chronological one without changing the endpoint or the app.

## API Contract

### `GET /api/feed?type=friends|local&cursor=&limit=` → 200 `FeedResponse`

Needs a Clerk session. Errors use the shared shape in [`api-conventions.md`](api-conventions.md#error-response-shape).

| Query | Values |
|---|---|
| `type` | `friends` (default) or `local`. Anything else is 400. `local` is post-MVP and always returns `{ "items": [], "nextCursor": null }`. FYP has its own endpoint (#118), so it isn't a type here. |
| `cursor`, `limit` | The cursor pagination in [`api-conventions.md`](api-conventions.md#cursor-based-pagination): `limit` 1-50, default 20. A malformed cursor, or one from another user's feed, is 400 `Invalid cursor`. |

Response types are in `shared-types` (`apps/shared-types/src/feed.ts`):

```typescript
type FeedType = 'friends' | 'local';

type FeedWheelPost = {
  id: string;
  photoUrl: string;          // the post's first photo
  placeName: string | null;  // place from search, dropped pin or custom name
  visitedOn: string;         // YYYY-MM-DD
};

type FeedItem = {
  trip: TripResponse;         // the same shape as GET /api/trips/:id
  likeCount: number;          // every like on the trip's posts, summed
  wheelPosts: FeedWheelPost[]; // the trip's first 5 posts with a photo, in trip order
};

type FeedResponse = PaginatedResponse<FeedItem>;
```

Each field maps to a part of the trip card in the redesign ([FEED-01a](https://www.figma.com/design/lhTYsgTRqh6Rhh2kBBCdvZ?node-id=47-1320)):

| Card | Field |
|---|---|
| Author, "· 1h" | `trip.owner`, `trip.publishedAt` |
| Big photo, title, "Kyoto · Apr 3 – 9" | `trip.coverImageUrl` (the trip's cover, else its first post's first photo), `trip.title`, `trip.destination`, `trip.startDate`, `trip.endDate` |
| The wheel, and the middle post's place under it | `wheelPosts` |
| Heart (not tappable) | `likeCount` |
| Save | `trip.saveCount`, `trip.savedByMe` |

The wheel isn't every post: it's capped at 5, and posts without a photo (only videos) are skipped. `trip.postCount` is the trip's real total, and the trip page reads every post from `GET /api/trips/:id/posts`, which has its own pagination.

A user who follows nobody, or whose follows haven't published anything, gets an empty page, not an error.

## Ordering and Pagination

The Friends feed is ordered by `(published_at DESC, id DESC)` and pages with the shared keyset helper. The cursor holds the last card's `published_at` and `id`, and its list name includes the viewer (`feed:friends:<userId>`).

- **New trips don't repeat or skip anything.** A trip published while someone is scrolling has a later `published_at`, so it sorts above the cursor. It shows up at the top on the next refresh, and the rest of the scroll is unchanged.
- **New posts don't move trips.** The order only uses `published_at`, which is set once when the trip is published.
- **Unfollowing mid-scroll** removes that person's trips from the following pages. Nothing repeats.

`published_at` is nullable in the schema, but a check constraint sets it exactly when the trip is published, and the query only reads published trips. The existing `trips (status, published_at)` index covers the order.

## Implementation

`apps/api/src/feed/`:

| File | What it does |
|---|---|
| `feed.controller.ts` | The route, validated by `dto/feed-query.dto.ts` |
| `feed.service.ts` | Returns the empty page for `local`. For `friends`, asks the ranking for a page of trip ids, then builds the cards in that order. |
| `feed-ranking.service.ts` | `FeedRankingService`, the abstract class every ranking extends. It's also the Nest token. |
| `chronological-feed-ranking.ts` | The MVP ranking described above |
| `feed.module.ts` | Binds `FeedRankingService` to `ChronologicalFeedRanking` |

A page takes four queries, however many cards it has:

1. The ranking: one page of trip ids.
2. The trips: `TripsService.findManyForViewer`. A trip deleted between the two queries isn't returned, so it's dropped instead of failing the page. It only checks that the viewer can see the trip, not that they follow its owner. Keeping the Friends feed to follows is the ranking's job.
3. The wheel posts: `PostsService.listWheelPostsForTrips` (the idea of loading every card's posts at once is from #59's `listForTrips`). One SQL query numbers each trip's posts that have a photo in trip order (`row_number()` over the trip) and keeps the first 5, with each post's first photo and place name. Only the posts sent are signed, so a 300-post trip costs the same as a 5-post one.
4. The likes: `PostsService.countLikesForTrips`, one grouped count per trip.

### Swapping the ranking

An algorithmic ranking (#5) extends `FeedRankingService` and is bound in `feed.module.ts` instead of `ChronologicalFeedRanking`:

```typescript
{ provide: FeedRankingService, useClass: AlgorithmicFeedRanking },
```

The controller, `FeedService` and the response shape don't change. A ranking only returns trip ids and a cursor, and it must only return published trips. It should page with the helpers in `common/pagination.ts`, or, like FYP, document why it doesn't.

## Seed Data

`npx prisma db seed` gives the seeded users these Friends feeds:

| User | Follows | Feed |
|---|---|---|
| Alex | Maya, Priya | Lisbon layover, Weekend in Copenhagen, 5 Days in Lisbon |
| Maya | Priya | Lisbon layover, Weekend in Copenhagen |
| Priya | Maya | 5 Days in Lisbon |

Maya's Porto draft and Alex's Sintra draft are in no one's feed, and nobody follows Alex, so his published Belém trip isn't either.

## Tests

- `apps/api/src/feed/feed.service.spec.ts`: `local` returns an empty page, cards come back in the ranking's order with any ranking, and trips that can't be loaded are dropped.
- `apps/api/test/feed.e2e-spec.ts`: an empty feed for a user who follows nobody; drafts, unfollowed users' trips and joined trips are excluded; the wheel posts come in trip order with their photo and place; the wheel stops at 5 and skips posts without a photo, while `postCount` stays the real total; `likeCount` sums every like on the trip's posts; publishing between page 1 and page 2 doesn't repeat or skip a trip; a post added after publishing doesn't move its trip; both feed types; bad types and cursors.

# UI-2: Content components

Shared cards, photo carousel and user and stat rows, in `apps/mobile/src/components/content/`. Screens use these instead of local copies, and supply data, navigation and action callbacks, including like and follow state. Props are documented on the components' types. They're built on the [UI-1 theme and primitives](ui-theme-and-primitives.md), with data types from `shared-types`. Current designs are in [Yuji v2](https://www.figma.com/design/lhTYsgTRqh6Rhh2kBBCdvZ).

## Components

| Component | What to know |
| --- | --- |
| `TripCard` | The one trip card, for the feed, Saved, search and the map. The wheel and likes only show when `wheelPosts` and `likeCount` are passed (from a `FeedItem`). `variant="compact"` (Saved) is just the photo, title and dates with owner. `TripCardSkeleton` is its loading shape. |
| `PostCard` | A tap on the photo or caption opens the post. Share with `sharePost` (`lib/share-post.ts`). |
| `MediaCarousel` | Images, with empty and failed-image fallbacks and no paging controls for one photo. `variant="card"` is PostCard's square version, with dots drawn outside it. |
| `UserRow` | A person, with an optional small button (Follow, Invite, Remove). |
| `StatRow` | Counts with icons. `onCountPress` makes the count its own button, so a like count can open who liked it while the heart still likes. A count of 0 isn't a target. |

## Preview and verification

The development-only route `/components-preview` shows these components, with bundled photos (credits in `apps/mobile/assets/preview/README.md`).

Run `npm run typecheck` and `npm run lint`. On a device, check carousel swiping, large text and component actions against the design.

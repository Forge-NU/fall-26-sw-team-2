# UI-2: Content components

Shared cards, photo carousel and user/stat rows for mobile screens. Components
use the UI-1 theme and primitives, with data types from `shared-types`.

Design: [Feed](https://www.figma.com/design/1x6D2dFUyxDqH5Ph9xSDFH/Feed?node-id=28-288)
and [Profile](https://www.figma.com/design/MCgpCJnIb9ybk2ka5lxDu5/Follower-List?node-id=5-3).

## Components

Import components from `@/components/content/<file-name>`.

| Component | Main props / usage |
| --- | --- |
| `TripCard` | `trip`, optional `likeCount` and `wheelPosts` (from the feed, `FeedItem`). Redesigned in #27 FEED-2 ("Trip card / Full" in the v2 wireframes): author and time, the big photo with title and dates, a snapping wheel of posts (`trip-wheel.tsx`) with the middle post's place, then likes (not tappable), save and share. Callbacks: `onPress` (the photo), `onPostPress(post)` (a wheel post), `onUserPress` and `onShare`. Without `wheelPosts` or `likeCount` those parts are hidden. `TripCardSkeleton` is its loading shape. `variant="compact"` (Figma "Trip card", REB-10 #167) is just the photo, the title and "Apr 3 – 9 · Maya Patel", for Saved. |
| `PostCard` | `post`, optional `stats`, `onPress`, `onUserPress`, `onShare` and `onLikesPress`. Redesigned in REB-10 #167 (Figma "Post card"): no border; the author with the place and their rating on one line; square photos; likes and comments on the left, the page dots (`PhotoDots`) in the middle, save and share on the right; then the caption and the date. A tap on the photo or caption calls `onPress`. Share with `sharePost` (`lib/share-post.ts`), the post's version of `shareTrip`. |
| `MediaCarousel` | `items`: image media. Supports swiping, arrows, page count and empty/failed-image fallbacks. Single photos hide paging controls. `variant="card"` is PostCard's: square, large radius, no badge or arrows, with `onIndexChange` for dots drawn outside it. |
| `UserRow` | `user`, optional `subtitle`, `verified`, `onPress` and `action`: a small button on the right with `title`, `onPress`, `loading` and `disabled`. Its `variant` is `tinted` (the default, for Follow or Invite) or `secondary` (for Following or Remove). |
| `StatRow` | `items`: counts with labels, optional icons, selection state and callbacks. `onCountPress` (with `countLabel`) makes the count its own button next to the icon, e.g. a like count that opens who liked it while the heart still likes. A count of 0 isn't a target. |

```tsx
import { TripCard } from '@/components/content/trip-card';
import { PostCard } from '@/components/content/post-card';

<TripCard trip={item.trip} likeCount={item.likeCount} wheelPosts={item.wheelPosts} onPress={openTrip} />
<PostCard post={post} stats={stats} onPress={openPost} onShare={sharePost} />
```

Screens supply data, navigation and action callbacks, including like/follow state.

Import `IconButton` from `@/components/ui/icon-button` for icon actions.
Use `icon`, `accessibilityLabel` and `onPress`, with optional `count`,
`selected`, `selectedIcon`, `disabled` and `variant="surface"`.

## Preview and verification

Run `npm start` in `apps/mobile` and press `w` to open the web app, then visit
`/components-preview`.
The development-only preview includes every UI-2 component, a five-day trip and
1-photo/30-photo carousel examples. Photos are bundled locally; credits are in
`apps/mobile/assets/preview/README.md`.

Run `npm run typecheck` and `npm run lint`. On a device, check carousel swiping,
rotation, large text and component actions against the design references.

# Map: Pins, Clusters and Location Pages

The endpoints behind the Map tab: the pins in a viewport, a place's page, and looking up a place from search by its ID. Product rules are in [`mvp-decisions.md`](../product/mvp-decisions.md#map-and-search); locations, dropped pins and ratings in [`locations.md`](locations.md).

Code: `apps/api/src/map/`. Types: `apps/shared-types/src/map.ts`. App: `apps/mobile/src/components/explore/`, `src/api/map.ts`, `src/hooks/use-map-pins.ts`, `src/lib/map/`.

## What's on the map

| Post | On the map? |
|---|---|
| In a published trip, at a place from search or a dropped pin | Yes |
| In a draft trip | Only your own, on your own map (`audience=me`, or `userId=<you>`) |
| In a draft you're a collaborator on | No. The map is published-or-own, like search. |
| With only a custom name, or no location | Never. It has no coordinates. |

- Posts by anyone you blocked, or who blocked you, don't count.
- A place with no matching posts isn't a pin.
- A post's author is its trip's owner.

### Filters

Every map and location endpoint takes the same filters, so a place's page matches the pin that was tapped. The rules are in `map-filter.ts`.

| Param | Meaning |
|---|---|
| `audience` | `everyone` (default), `friends` (people you follow, not you) or `me`. The app labels `everyone` as Global and defaults to Friends. |
| `userId` | Only this person's posts. The app sends it instead of `audience`. An unknown ID gives no pins. |
| `category` | Pins: places in this category. Location pages accept and ignore it, since every post at a place shares its category, so the app can send the tapped pin's filters unchanged. |

Ratings follow the filters: a pin's `rating` comes from the matching posts, while `location.rating` is always the stored, all-time one.

## `GET /api/map/pins`

Signed in. Takes `north`, `south`, `east`, `west` and the [filters](#filters). `west > east` means the viewport crosses the antimeridian.

- At most `MAX_MAP_PINS` pins. Up to that many places in view, one `place` pin per place, most posts first; beyond it, grid clusters and `clustered: true`. A cell with one place is still a `place` pin.
- `totals` counts every matching place and post in view, returned as pins or not.
- Each pin carries its rating, so the map needs no other request.
- `400` for a missing or out-of-range bound, `north` below `south`, or an unknown `audience` or `category`.

### How it's built

Two queries in `map-query.ts`: places in the viewport, then, only if they exceed the cap, the same rows grouped by grid cell in SQL. The API never loads every place to trim it. Counting posts for every place in view is fine at thousands of places per city; far beyond that, totals could be materialized per place.

The grid (`gridFor`, `map-viewport.ts`) is lined up with the whole world rather than the viewport, so a place stays in the same cluster as the map pans, and a cell edge always falls on the antimeridian. `apps/api/test/map-explain.ts` checks the query plans against a large seeded city.

## Location pages

All take the [filters](#filters).

| Endpoint | Returns |
|---|---|
| `GET /api/locations/:id` | The location with `postCount` and filtered `rating` |
| `GET /api/locations/:id/posts` | Posts, newest first, [cursor paginated](api-conventions.md#cursor-based-pagination) |
| `GET /api/locations/:id/trips` | Trips with a matching post here, newest start date first, cursor paginated |
| `GET /api/locations/:id/photos` | The most-saved matching posts, a short unpaginated list |
| `GET /api/locations/:id/people?sort=saves\|reviews` | People with matching posts here and their counts here |

- A cursor is tied to the place and filters; using it with others is a `400`.
- `404` for no such location, or a dropped pin with no matching post: a pin is only as public as its post. A place from search with no matching posts is a `200` with nothing, since it may be saved or in a bucket.

**`GET /api/locations/lookup?placeId=`** returns the detail if Yuji already has a row for this place from search, else `404`. It never creates a row. Map search shows real-world places from search, and this tells a place already on Yuji from a new one. Dropped pins are never found here.

## Categories

`food`, `hotels`, `sightseeing` or `activities`, or null for rows without one. Set only when the row is created ([`locations.md`](locations.md#post-apilocationsresolve)). Place search and `GET /api/search` filter by it too.

## The app

- **Loading.** Pins are requested once the map settles, with bounds rounded outward so small pans reuse the cache. The last pins stay up while the next load or if they fail.
- **Places not on Yuji.** With a category chip on, the map also shows that category's places from `GET /api/places/category`. Tapping one, or a search result, calls `lookup` first: a place already on Yuji opens its own sheet, a new one opens a sheet that stores nothing.
- **Log a visit** opens the composer with the place picked. A new place is only resolved when the post is submitted, so backing out leaves no row. A dropped pin has no Log a visit, since it belongs to its one post.
- **Google's map on iOS.** Google's terms don't allow Google places on another provider's map, so iOS builds draw Google Maps (`apps/mobile/src/lib/map-provider.ts`; `app.config.ts` needs `GOOGLE_MAPS_IOS_API_KEY` and fails an EAS build without it). **Expo Go on iOS has no Google Maps SDK and shows Apple's map**: fine for development, never for testers.
- **Google's logo must stay visible**, so the map is padded to keep it above the bottom card or sheet (it is covered only while the keyboard puts the sheet full height).

## One traveler's map

A profile's **Map** button opens the Map tab filtered to that person (`apps/mobile/src/lib/map/traveler-map.ts`). Each tap is a new request, so tapping again after clearing the filter applies it again.

- Every request sends `userId`, so pins, sheets and counts are all that person's, and the audience menu is hidden. Someone else's drafts never show; your own do on your own map.
- The map zooms once to fit all their places, asked for over the whole world with no category, and that wins over the user's location. No places at all shows an empty card.
- Clearing the person chip restores the previous audience. "See everyone's posts here" on a place sheet clears the filter and switches to Global.

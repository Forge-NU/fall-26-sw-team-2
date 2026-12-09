# Map: Pins, Clusters and Location Pages

Status: Built
Issue: #46 (MAP-2); the app and the place sheet's photos and people are #47 (MAP-3); one traveler's map is #95 (MAP-4)
Unblocks: #47 MAP-3 (live map), #95 MAP-4 (a traveler's map), #139 PLACE-2 (the map's Save button needs real location ids)

## Overview

The endpoints behind the Map tab: the pins in a viewport, a place's page, and looking up a place from search by its id. Product rules are in [`mvp-decisions.md`](../product/mvp-decisions.md#map-and-search). Locations themselves, dropped pins and ratings are in [`locations.md`](locations.md).

Code: `apps/api/src/map/`. Types: `apps/shared-types/src/map.ts` (`MapPin`, `MapPinsQuery`, `MapPinsResponse`, `LocationDetailResponse`, `LocationPhotosResponse`, `LocationPeopleResponse`) and `LocationCategory` in `locations.ts`. The app: `apps/mobile/src/components/explore/`, `src/api/map.ts`, `src/hooks/use-map-pins.ts` and `src/lib/map/live-map.ts`.

## What's on the map

| Post | On the map? |
|---|---|
| In a published trip, at a place from search or a dropped pin | Yes |
| In a draft trip | Only your own, on your own map (`audience=me`, or `userId=<you>`) |
| In a draft you're a collaborator on | No. The map is published-or-own, like search. |
| With only a custom name, or no location | Never. It has no coordinates. |

- A place with no matching posts isn't a pin.
- Dropped pins (`provider = 'custom'`) are pins like any other, labeled with the name the person typed. A pin's page only ever has its one post.
- A post's author is its trip's owner, so "posts by X" means posts in X's trips.

### Filters

Every endpoint below takes the same filters, so a place's page matches the pin that was tapped.

| Param | Values | Meaning |
|---|---|---|
| `audience` | `everyone` (default), `friends`, `me` | Whose posts count. `friends` is people you follow, not you. `me` is the same as `userId=<you>`. The app's menu is Me, Friends (default), Global; Global sends `everyone`, and the app always sends `audience` (except with `userId`). |
| `userId` | A user id | Only this person's posts (#95 MAP-4). Combines with `audience`, but the app sends one or the other. An unknown id gives no pins. |
| `category` | `food`, `hotels`, `sightseeing`, `activities` | Pins: places in this category. The location pages accept it and ignore it, since every post at a place shares the place's category, so the app can send the tapped pin's filters unchanged. |

Ratings follow the filters. For `everyone` without `userId`, a place's rating is the same as its stored totals (`rating_sum`, `rating_count`, RATE-1), since both count every rated post in a published trip. For `friends`, `me` or `userId`, it's computed from just the matching posts. `location.rating` on a pin is always the stored, all-time rating; the pin's own `rating` is the filtered one.

## `GET /api/map/pins`

Query: `north`, `south`, `east`, `west` (degrees, required) and the [filters](#filters). `west > east` means the viewport crosses the antimeridian.

Response `200` `MapPinsResponse`:

```json
{
  "pins": [
    {
      "kind": "place",
      "location": { "id": "uuid", "provider": "geoapify", "name": "Pastéis de Belém", "category": "food", "latitude": 38.697464, "longitude": -9.203213, "rating": { "average": 4.3, "count": 3 }, "...": "the rest of LocationResponse" },
      "postCount": 3,
      "rating": { "average": 4.3, "count": 3 }
    },
    {
      "kind": "cluster",
      "id": "9:118:180",
      "latitude": 38.71,
      "longitude": -9.14,
      "locationCount": 42,
      "postCount": 57,
      "rating": { "average": 4.1, "count": 30 },
      "bounds": { "north": 38.74, "south": 38.69, "east": -9.11, "west": -9.18 }
    }
  ],
  "clustered": true,
  "totals": { "locationCount": 640, "postCount": 812 }
}
```

- **At most 300 pins** (`MAX_MAP_PINS` in `map-viewport.ts`).
- **Zoomed in** (300 places or fewer in view): one `place` pin per place, most posts first.
- **Zoomed out** (more than 300): grid clusters instead, and `clustered: true`. A cell with only one place comes back as a `place` pin.
- **`totals`** is every matching place and post in view, whether or not they came back as pins, for the Around card ("3 food places from friends"). With `category`, it counts that category.
- Every pin carries its rating (or `null`), so the map needs no other request to show it.

Errors: `400` for a missing or out-of-range bound (latitudes -90 to 90, longitudes -180 to 180), `north` below `south`, or an unknown `audience` or `category`.

### How it's built

Two queries, both in `map-query.ts`:

1. **Places.** Locations inside the viewport box, joined to their matching posts and grouped by location, `LIMIT 301`. If 300 or fewer come back, those are the pins.
2. **Clusters**, only when the first query hit 301. The same rows, grouped by grid cell in SQL, with each cell's counts, combined rating, average position and bounds. A window function adds the viewport's totals. The API never loads every place to trim it.

The grid (`gridFor` in `map-viewport.ts`) uses square cells of 360 / 2^zoom degrees, lined up with the whole world rather than the viewport, so a place stays in the same cluster as the map pans. The zoom is the largest one where the viewport's longer side is at most 16 cells, so at most 17 x 17 = 289 cells are in view. Because 360 is a whole number of cells, a cell edge always falls on the antimeridian, and no cell spans it. A cluster's `id` is `zoom:column:row`.

The viewport is `point(longitude, latitude) <@ box(...)`, using the `map_locations_point` GiST index (migration `20261128201106_map_category_and_point_index`). Across the antimeridian it's two boxes, `[west, 180]` and `[-180, east]`, which Postgres combines with a BitmapOr.

### Performance

`test/map-explain.ts` adds 5,000 places with posts in one city inside a rolled-back transaction and runs `EXPLAIN (ANALYZE, BUFFERS)` on both queries:

```
MAP_EXPLAIN_DATABASE_URL=postgresql://... npx ts-node test/map-explain.ts
```

On a laptop every case uses `map_locations_point`. A few streets takes under 1 ms; all 5,000 places in the city, clustered, about 14 ms.

## Location pages

All take the [filters](#filters), so the page matches the pin. `audience` and `userId` decide whose posts count; `category` is accepted and ignored.

**`GET /api/locations/:id`** → `200` `LocationDetailResponse`: the `LocationResponse` (name, address, category and so on) plus `postCount`, with `rating` and `postCount` following the filters.
- `404` no such location, or a dropped pin with no matching post (a pin is only as public as its post)
- A place from search with no matching posts is a `200` with `postCount: 0`, since it may be saved or in a bucket

**`GET /api/locations/:id/posts`** → `200` paginated `PostResponse`, newest first (`created_at`, then `id`).

**`GET /api/locations/:id/trips`** → `200` paginated `TripResponse`: the trips with a matching post here, newest start date first (`start_date`, then `id`).

Both lists use the [API-2 cursor helper](api-conventions.md#cursor-based-pagination) (`?cursor=&limit=`, 1-50, default 20). The cursor names the place and the filters, so a cursor from one filter is a `400` on another. Same `404`s as the detail.

**`GET /api/locations/:id/photos`** (MAP-3) → `200` `{ items: PostResponse[] }`: the place's most-saved matching posts, at most 10, most saves first, then newest. The sheet shows each post's first photo and its `saveCount`. Not paginated.

**`GET /api/locations/:id/people?sort=saves|reviews`** (MAP-3) → `200` `{ items: LocationPerson[] }`: at most 20 people with matching posts here, each with `saveCount` (saves on their matching posts here), `reviewCount` (their rated matching posts here), `postCount`, and the trip of their newest matching post here. Ordered by the sort's count, then the other count, then posts. `sort` defaults to `saves`; anything else is a `400`. Saves are counted per post before grouping, so they can't multiply the other counts.

Both take the [filters](#filters) and have the same `404`s as the detail.

**`GET /api/locations/lookup?placeId=`** → `200` `LocationDetailResponse` if someone has already put this place from search on Yuji (posted there, saved it or added it to a bucket), or `404`. It never creates a row. Map search shows real-world places from search (decided 2026-11-24), and this is how the app tells a place that's already on Yuji from a new one. `placeId` is the stable ID from `GET /api/places/details` or `/category` ([`locations.md`](locations.md#place-search-apiplaces)). Dropped pins aren't places from search, so they're never found here.

## Categories

`locations.category` is `food`, `hotels`, `sightseeing` or `activities`, or null for places created before it existed. `POST /api/locations/resolve` takes an optional `category` for places from search and pins. For a place it defaults to Geoapify's category mapped to these four (`categoryFromGeoapify`, `apps/api/src/places/geoapify-mapping.ts`), and the person can change it. It's only used when the request creates the row (first write wins), so a place's category never changes after that. Place search takes `category` too (`type=places`, and the All preview's places).

## The app (MAP-3 #47)

- **Pins.** `useMapPins` asks once the map has settled for 350 ms, with the viewport rounded outward to a grid about an eighth of its height (`roundBounds`), so small pans reuse the request and its cache. The last pins stay up while the next load, and a failure is a toast with Try again. A rated place is a coral bubble with its average; an unrated place, a dropped pin or a place from search not on Yuji is a coral dot under its name; a cluster is a count that zooms to its `bounds` on tap.
- **Filters.** The Friends ▾ menu is Me, Friends (the default) and Global (`everyone`). One category chip at a time; tapping it again shows everything.
- **Places not on Yuji.** With a category chip on, the map also shows places of that category in view from `GET /api/places/category` (Geoapify `/v2/places`, up to 25, none across the antimeridian; categories in `GEOAPIFY_CATEGORIES`), with the Geoapify and OpenStreetMap credit over the Around card. Tapping one, or a search result, calls `lookup` first: a place already on Yuji opens its own sheet, a new one opens a sheet that stores nothing.
- **Log a visit** opens the composer with the place picked (`place` route param, `lib/composer-place.ts`). A new place is only resolved (`POST /api/locations/resolve` with its `placeId`; the API looks up the rest) when the post is submitted, so backing out leaves no row. A dropped pin has no Log a visit, since a pin belongs to its one post.
- **The Around card** names the visible place pins' most common city, or "Around here", and counts `totals`: "15 travel logs from friends", or with a category, "3 food places from friends".
- **Google's map on iOS** (LOC-10 #265). Google's terms don't allow Google places (LOC-6) on another provider's map, so every iOS build (development, preview, production) draws Google Maps: `provider={mapProvider}` on Explore and the drop-a-pin map (`components/explore/map-provider.ts`, rule in `lib/map-provider.ts`). `app.config.ts` adds `react-native-maps`'s config plugin with `GOOGLE_MAPS_IOS_API_KEY` (the iOS-only key, restricted to `com.forgenu.yuji`), from EAS env for EAS builds and from your shell or `apps/mobile/.env` locally; an EAS iOS build without it fails at config time instead of shipping a blank map. **Expo Go on iOS has no Google Maps SDK, so it shows Apple's muted map**: fine for development, never for testers. Expo Go PR previews have this gap until LOC-11 (#266) moves previews to development builds.
  - **Logo.** Google requires its logo to stay visible. Explore pads the map's bottom (`mapPadding`) by the Around card's height or, with a sheet open, the sheet's resting height, so the logo sits above them. Google centres the camera in the padded area, so `flyTo` drops its sheet offset on Google's map. With the keyboard up the sheet goes full height and covers the logo along with the rest of the map. The drop-a-pin map pads evenly by half its corner radius, which keeps the centre under the pin.
  - **Style** (`map-style.ts`): cream land, sage parks, pale water as before; labels kept to cities, main streets and water. Neighbourhood, parcel, side-street and transit-stop labels are hidden, so Google's label font shows less.
- **Location.** The map starts on the user's location, or the whole world without it. Near me recenters; with location off it's the system alert (Not now, Open Settings), and a failed fix is an info toast.

## One traveler's map (MAP-4 #95)

A profile's **Map** button (your own or someone else's) opens the Maps tab filtered to that person: `openTravelerMap` in `lib/map/traveler-map.ts` navigates to `/maps?traveler=<userId>&at=<tap time>`. `at` makes every tap a new request, so tapping Map again after clearing the filter applies it again.

- **Filters.** Every request sends `userId` instead of `audience`, so the pins, the place sheet and the Around card's top places are all that person's. The API's rules decide drafts: someone else's never show, and your own do on your own map. The Friends ▾ chip is hidden, since audience doesn't apply to one person. Category chips still work.
- **The person chip** ("Showing Maya's places", or "Showing your places") sits under the chips. Its ✕ clears the filter and puts back the audience you had.
- **Zoom to fit.** `useTravelerPins` asks for the person's pins over the whole world once (`WORLD_BOUNDS`, no category). `pinsExtent` takes the box around their places, using a cluster's `bounds` when there are more than 300, and the map animates to `fitRegion` of it once per tap. Their places win over the user's location.
- **Empty.** If that request has no places, the Around card is replaced by the empty card ("Maya hasn't posted any places yet"). The map zooms out to the world, and a location fix that comes later still centers on the user. A failed request toasts.
- **The place sheet** adds "See everyone's posts here", which clears the filter and switches to Global so the same sheet shows everyone's posts.
- **The Around card** counts their posts in view: "8 posts from Maya".

## Seed data

`prisma/seed.ts` adds Porto (Alex's trip; Maya doesn't follow Alex) and Tokyo (Priya's trip; Maya follows Priya) to Lisbon and Copenhagen, so signed in as Maya, Friends and Global show different pins and ratings. Every seeded place has a category.

## Follow-ups

- The audience and category rules are in `mvp-decisions.md` as proposed; the team still needs to confirm them.
- The pins query counts posts for every place in view before clustering. That's fine at thousands of places per city. At much larger scale, the totals could move to a materialized table per place.

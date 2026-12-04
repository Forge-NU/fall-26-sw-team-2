# Advanced search (#93)

`GET /api/search` requires authentication. Request and response types are in
`shared-types/search.ts`. Search excludes draft trips and their posts, even
when the viewer owns them.

## Parameters

| Parameter | Usage |
| --- | --- |
| `q` | Required, trimmed, maximum 200 characters. Fewer than 2 characters returns empty results. |
| `type` | `people`, `places`, `trips` or `posts`. Omit for up to 3 results per type. |
| `from`, `to` | Inclusive YYYY-MM-DD range: overlapping trips or posts visited within the range. |
| `minRating` | Minimum place average, 1–5. Applies to places and posts. |
| `lat`, `lng`, `radiusKm` | Distance filter. Requires both coordinates; applies to places, posts and trips with a post inside the radius. A post at a dropped pin (#94) has coordinates, so it counts; a post with only a custom name, or no location (#143), doesn't. |
| `sort` | `relevance` (default) or `newest`. |
| `limit`, `cursor` | For a selected type: default 20, maximum 50. |

Filters that do not apply to a result type are ignored. Invalid values or
reversed date ranges return 400.

## Responses

Without `type`: `{ people, places, trips, posts }`, each an array.
With `type`: `{ items, nextCursor }`.

People include `isFollowing`. Places include coordinates, `postCount` and
`rating: { average, count } | null`; dropped pins (`provider = 'custom'`, #94)
are excluded from place results, since they're personal spots. Post text search
still matches a pin's name, like a place from search's.
Trips and posts use the existing response shapes. Place ratings use the shared
#91 mapper and totals from rated posts in published trips. Unrated places have
`rating: null` and do not match `minRating`; thresholds use the unrounded average.

Pagination uses the sort key and ID. Cursors are scoped to the viewer and query;
reusing one with different filters or sort returns 400.

## Pending integrations

- **#90:** Replace `search-cursor.ts` with the shared pagination helper.

## The app (REB-9 #166)

Search lives in the Maps tab's sheet: `components/search/search-results-panel.tsx`, `search-filters-sheet.tsx`, and the rules in `lib/search/filters.ts` (frames MAP-05a to 05i, 06a, 06b).

- **Scopes and their controls** (`searchControls`). All and Posts: Sort and the Filters button. Places: Sort and a Rating menu. Trips: Sort and a Dates button, which opens the Filters sheet on its calendar. People: only the count. The category chips sit under the scopes on All and Places, and send `category`. The same chip also limits "More places" to that category (`category` on `GET /api/places/autocomplete`).
- **The Filters sheet** holds only Dates and Rating (Any, 4+, 4.5+), shows only the rows that apply to the scope, and applies each pick at once. There's no Apply or Reset. The Filters button's badge counts the dates and rating that are set. "Clear filters" on the empty state clears the dates, rating and category, and keeps the sort.
- **Distance isn't in the app.** The API still takes `lat`, `lng` and `radiusKm`, but the app no longer sends them.
- **The count** ("7 places", "11 results") counts what's loaded, since the API returns no totals, with a + when there's more: "20+ places".
- **States.** Under 2 characters it shows only the scopes and chips. Loading is a skeleton, a failure is `LoadError` ("Couldn't load results"), and no matches is "No results", with Clear filters when a filter is set. Empty sections on All are hidden.
- **Results open directly**: a post opens its page, a trip its trip page, a person their profile and a place its sheet on the map.

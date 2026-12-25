# Advanced search

`GET /api/search` requires authentication. Request and response types are in
`apps/shared-types/src/search.ts`; code is in `apps/api/src/search/`. Search
excludes draft trips and their posts, even when the viewer owns them or
collaborates on them.

## Parameters

| Parameter | Usage |
| --- | --- |
| `q` | Required, trimmed, maximum 200 characters. Fewer than 2 characters returns empty results. |
| `type` | `people`, `places`, `trips` or `posts`. Omit for a preview of up to 3 results per type. |
| `from`, `to` | Inclusive YYYY-MM-DD range: overlapping trips, or posts visited within it. |
| `minRating` | Minimum place average, 1 to 5. Places and posts. Unrated places never match; the average isn't rounded first. |
| `lat`, `lng`, `radiusKm` | Distance filter; requires both coordinates. Places, posts, and trips with a post inside the radius. Dropped pins count; a custom name or no location doesn't. |
| `category` | Places only. |
| `sort` | `relevance` (default) or `newest`. |
| `limit`, `cursor` | With a `type` only: default 20, maximum 50. |

Filters that don't apply to a result type are ignored. Invalid values or
reversed date ranges return 400. Cursors are scoped to the viewer and query;
reusing one with different filters or sort returns 400.

Place results need at least one published post. Dropped pins are excluded from
them, since they're personal spots. Post text search still matches a pin's name, like any place name.

## Google places

Google rows store no name ([locations.md](locations.md#google-places-what-is-stored)),
so text can't match them. For Places, Posts and the preview, the search first
asks Google's Text Search for the text's place IDs and matches those against the
stored ones.

- **One call per request**, shared by the preview's sections; none for People or
  Trips, or for text under 3 characters. Each page of a tab asks again. Only
  `places.id` is requested, the IDs-only tier Google doesn't bill (it still
  counts toward `GOOGLE_PLACES_DAILY_LIMIT`).
- **Biased to the search circle**, not limited to it. Distance, rating and
  category filters run in SQL on the stored row, as for any place.
- **Ranking**: in Places, Google matches come first, in Google's order. In
  Posts they rank among the text matches, so an exact caption match still wins
  (`search-query.ts`).
- **Google failing** is logged, and search answers from stored names only.
- Names in results come from the
  [live fill](locations.md#google-places-live-names).

## The app

Search lives in the Map tab's sheet (`apps/mobile/src/components/search/`; the
rules are in `src/lib/search/filters.ts`, including which controls each scope
shows). State and request behavior are in [search-filters.md](search-filters.md).

- The category chips, on All and Places, also limit "More places" from
  `GET /api/places/autocomplete`.
- The Filters sheet holds Dates and Rating and applies each pick at once. There
  is no Apply or Reset. "Clear filters" on the empty state clears dates, rating
  and category, and keeps the sort.
- The app sends no distance filter, though the API supports it.
- The API returns no totals, so the result count is what's loaded, with a `+`
  when there's more.

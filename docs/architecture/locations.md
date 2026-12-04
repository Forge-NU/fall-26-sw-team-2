# Locations: Place Search and the Resolve Endpoint

Status: Built
Issues: #37 (LOC-1), #94 (LOC-2, dropped pins), #46 (MAP-2, categories), #217 (LOC-4, Geoapify on the server)

## Overview

One shared definition of a location, used by posts, stories, the map and search. The `locations` table itself is defined in [`itinerary-schema.md`](itinerary-schema.md#locations). This doc covers place search (`/api/places/*`) and the endpoint that turns a place the user picked into something a post can reference.

Product rules are in DOC-1 ([`mvp-decisions.md`](../product/mvp-decisions.md#locations)), including why the provider is Geoapify and the attribution it needs. If this doc disagrees with DOC-1, DOC-1 wins.

Code: `apps/api/src/locations/` and `apps/api/src/places/`. Request and response types are in `apps/shared-types/src/locations.ts`.

## How a location gets onto a post

1. The app searches with `GET /api/places/autocomplete`. The user taps a result, or types a name search doesn't know and picks **Drop a pin** or **Just the name**.
2. The app sends it to `POST /api/locations/resolve`: for a place, only its `placeId`.
3. The app creates the post (`POST /api/posts`) or story (`POST /api/stories`) with either:
   - `locationId`: the `location.id` from a `place` or `pin` result, or
   - `customLocationName`: the `name` from a `custom` result.

   Or with neither. A location is optional on posts (#143 POST-4) and stories.

Three kinds of location, or none:

| Kind | Stored as | Coordinates | On the map and in radius search | Place search | Rated |
|---|---|---|---|---|---|
| Place from search | A shared `locations` row, `provider = 'geoapify'`. Two posts at the same place share it. | Yes | Yes | Yes | Yes, averaged over every post there |
| Dropped pin | Its own `locations` row, `provider = 'custom'`, used by one post or story | Yes | Yes, labeled with the typed name | No | Yes, the one post's rating |
| Custom name | `posts.custom_location_name` / `stories.custom_location_name`, no row | No | No | No | No |
| No location | Both columns `NULL` | No | No | No | No |

## Dropped pins

#94 (LOC-2). For a spot search doesn't list (a hidden beach, a trailhead, a friend's rooftop). The user types the name, taps **Drop a pin**, and pans a map under a fixed pin.

- **Never merged.** Every pin is a new row with a generated `provider_place_id`, even at the same name and coordinates. Two people's "secret beach" aren't the same place.
- **One owner, one use.** `locations.created_by` is the user who dropped it (null for places from search). Only that user can attach it, and only to one post or story. Attaching someone else's pin, or a pin another post or story already uses, is a `400`. The check runs in the post or story transaction and locks the pin row `FOR UPDATE`, so two requests can't both take the same pin. Places from search aren't locked (`assertCanAttachLocation` in `apps/api/src/locations/custom-locations.ts`).
- **Deleted with its post or story.** The `delete_unused_custom_location` trigger on `posts` and `stories` (migration `20261112120000_custom_location_pins`) deletes the pin, in the same transaction, once its post or story stops using it: deleted, deleted by a cascade (trip or account deleted), an expired story removed by the cleanup job, a post edited to another location, or a post with its location removed (#143 POST-4). A trigger rather than app code so the cascades that never reach the app are covered. It only deletes `provider = 'custom'` rows that nothing references, so places from search are never deleted.
- **Unused pins.** A pin is created when the user confirms it, before the post exists. If the composer is abandoned, the hourly stories cleanup job deletes pins over 24 hours old that no post or story uses (`StoriesCleanupService.deleteUnusedPins`). Account deletion deletes the user's unused pins right away. A post draft retried after its pin was cleaned up gets `Location not found`, and the app drops the same pin again and retries.
- **Public.** A pin is as public as its post or story. The app shows "Anyone can see this pin." before Confirm.
- **Search.** Post and trip radius filters (#93 SRCH-3) join `locations`, so they include pins. Place search (`type=places`) filters `provider <> 'custom'`, since a pin is a personal spot, not a shared place.
- **Ratings.** A post with a pin has a `location_id`, so it can be rated (RATE-1), and the pin's `rating` is that post's. A post with only a custom name, or no location, still can't be rated.
- **Map (MAP-2, #46).** Built; see [`map.md`](map.md). Pins are pins like any other `locations` row, labeled with `name` (the typed name). A pin's location page only ever has its one post, and it's a `404` when that post isn't visible, since a pin is only as public as its post. Posts with only a custom name, or no location, have no coordinates and stay off the map.

## Place search: `/api/places/*`

#217 (LOC-4). The app never calls a map provider and holds no provider key. These endpoints call [Geoapify](https://apidocs.geoapify.com) with `GEOAPIFY_API_KEY` (`apps/api/.env` locally, the `yuji/staging/geoapify` secret on staging) and return the shared-types shapes. All need a signed-in user, so the quota is spent on Yuji's users.

| Endpoint | Geoapify call | Returns |
|---|---|---|
| `GET /api/places/autocomplete?q=` | `/v1/geocode/autocomplete` | Up to 8 `PlaceSuggestion`s |
| `GET /api/places/details?id=` | `/v2/place-details` | A `ProviderPlace`, `404` if Geoapify doesn't know it |
| `GET /api/places/category?category=&west=&south=&east=&north=` | `/v2/places` with `conditions=named` | Up to 25 `ProviderPlace`s of one category in the box, for the map's category chips. A box across the antimeridian gets none. |
| `GET /api/places/geocode?q=` | `/v1/geocode/search` | `{ point }`: where a trip's destination is, its kind and country, or `null`. Never stored. |

**Autocomplete scope.** `scope=poi` (the default) asks for `type=amenity` with one filter: a circle around the viewport's center (`west`, `south`, `east`, `north`) if sent, covering the whole viewport and at least 50 km across so a zoomed-in map still finds places just off screen (a rect filter left two results for "fenway" on a zoomed-in Boston map), else a circle (`latitude`, `longitude`, `radiusKm`, at most 1,000), else `countryCode`. Location bias alone isn't enough: "Tivoli Gardens" near Copenhagen returned a street 6,000 km away. Unscoped only when the app has nothing to go on (no trip, no location permission). `scope=area` is New trip's destination search: Geoapify's `type` takes one value, so it asks for countries, states and cities and merges them by Geoapify's importance. `category` keeps only that category's points of interest (the map search's chips). It asks Geoapify for 20 and shows 8, after dropping transit stops, bike and car rentals, parking and services (`NOISE_CATEGORIES`), which crowd out the places people post about.

Where the app scopes:

- **Location picker** (`lib/search-area.ts`): the trip's destination, geocoded. A country searches the whole country, a region 250 km around it, a city or anything else 60 km. Then the trip's latest post with a place, then where the device is (only if permission was already given), else unscoped.
- **Map search**: the map's viewport. Without a category chip it also asks for areas, listing up to 3 cities or countries under the points of interest, so a search can move the map elsewhere.

**Place IDs.** Geoapify's `place_id` isn't stable across its endpoints: autocomplete, place details and places each return a different one for Tivoli. So the ID a row stores, and the `placeId` that details and category return, is the OpenStreetMap type and ID when there is one: `w314752241` is way 314752241 (`n` node, `r` relation). Otherwise it's Geoapify's `place_id`. Autocomplete only has Geoapify's `place_id`; resolve and details accept either. The map search hides a suggestion that's already a Yuji place by name and distance (same name within 200 m, `lib/search/world-places.ts`), since its ID can't be compared.

**Area.** `areaOf` in the same file sets `locations.area` (`LocationResponse.area`, #136 BUCKET-1): the most local named area Geoapify gives (`suburb`, `quarter`, `neighbourhood`, `district`), else its `street` field, written as the address writes it when the address's first part names that street ("R. de Belém 84-92"), else the street and `housenumber`. The street never comes from the address text alone, so a postcode line like "1100-148 Lisboa" can't become the area. Anything that only repeats the name or the city is skipped. Bucket and Saved > Places rows show it under the name. It's null for dropped pins and when Geoapify has none. Rows resolved before it existed get it the next time they're resolved: the one field resolve changes on an existing row, from one Geoapify details call (if that fails, the place still resolves without it).

**Categories.** `categoryFromGeoapify` in `apps/api/src/places/geoapify-mapping.ts` maps Geoapify's categories onto the four, first rule wins: `accommodation` is hotels; `catering` and `commercial.food_and_drink` are food; museums and culture are sightseeing; the rest of `entertainment`, `sport`, beaches, nightlife and `leisure` are activities; `tourism`, heritage, places of worship, historic buildings and parks are sightseeing. `GEOAPIFY_CATEGORIES` lists what each chip asks `/v2/places` for.

**Cache.** Successful Geoapify responses are cached in memory for a day (`TtlCache`, at most 5,000 entries per API task), keyed on the path and params. Coordinates are rounded to 4 decimals (about 10 m) first, so small map moves reuse an entry. That keeps a busy day inside the free tier (3,000 credits) and skips Geoapify's 0.5-1.3 s on repeat searches. Geoapify's terms allow storing and caching.

**Errors.** No key, or Geoapify answering `401`, `402`, `403` or `429` (bad key, quota used up): `503` "Place search is unavailable". A timeout (8 s) or other failure: `502`. The key is never logged or returned.

**Attribution.** `components/location/place-attribution.tsx` shows "Powered by Geoapify · © OpenStreetMap contributors", linked, under place search results (location picker, New trip, map search) and a new place's sheet, and on the map while it shows places from search.

## `POST /api/locations/resolve`

Auth: signed in (`ClerkAuthGuard`). Otherwise `401`.

Finds the `locations` row for a place from search, creating it from Geoapify's place details if needed. For a dropped pin, always creates a new row owned by the caller. For a custom name, it validates the name and returns it without writing anything.

### Request

Place from search: only its ID, from autocomplete, the category chips or details. The API looks up the name, point and address itself, so the app can't put made-up data on a shared row.

```json
{ "kind": "place", "placeId": "n398922337", "category": "food" }
```

| Field | Required | Rules |
|---|---|---|
| `kind` | Yes | `place`, `pin` or `custom` |
| `placeId` | For `place` | An OSM ID (`n`, `w` or `r` then digits) or a Geoapify `place_id` (16 to 256 hex characters) |
| `name` | For `pin` and `custom` | Trimmed, not empty, at most 100 characters counted as Unicode code points, the way Postgres counts them (matches `posts.custom_location_name`), so `❤️` counts as 2 |
| `latitude` | For `pin` | Number, -90 to 90. Stored to 6 decimal places. |
| `longitude` | For `pin` | Number, -180 to 180. Stored to 6 decimal places. |
| `category` | No, `place` and `pin` only | `food`, `hotels`, `sightseeing` or `activities` (#46 MAP-2). For a place it defaults to the one mapped from Geoapify's categories. Only used when the request creates the row, so a place's category never changes after that. |

Dropped pin: the typed name and the point under the pin.

```json
{ "kind": "pin", "name": "Hidden cove below Praia da Ursa", "latitude": 38.789811, "longitude": -9.499287 }
```

Custom location:

```json
{ "kind": "custom", "name": "Tia Rosa's kitchen" }
```

A place with any field besides `placeId` and `category`, a custom request with anything besides `name`, a pin with any field besides `name`, `latitude`, `longitude` and `category`, or any request with an unknown field, is a `400`. The old `kind: "mapbox"` is a `400` too.

### Response: `200`

`200` whether the row was just created or already existed. A pin always creates a row and is still `200`.

```json
{
  "kind": "place",
  "location": {
    "id": "uuid",
    "provider": "geoapify",
    "providerPlaceId": "n398922337",
    "name": "Pastéis de Belém",
    "address": "R. de Belém 84-92, 1300-085 Lisboa" | null,
    "latitude": 38.697464,
    "longitude": -9.203213,
    "city": "Lisbon" | null,
    "region": "Lisbon" | null,
    "countryCode": "PT" | null,
    "category": "food" | null,
    "rating": { "average": 4.3, "count": 3 } | null
  }
}
```

`location` is the same `Location` shape the post endpoints return ([`itinerary-schema.md`](itinerary-schema.md)).

```json
{
  "kind": "pin",
  "location": {
    "id": "uuid",
    "provider": "custom",
    "providerPlaceId": "generated uuid",
    "name": "Hidden cove below Praia da Ursa",
    "address": null,
    "latitude": 38.789811,
    "longitude": -9.499287,
    "city": null,
    "region": null,
    "countryCode": null,
    "category": null,
    "rating": null
  }
}
```

`created_by` isn't returned.

```json
{ "kind": "custom", "name": "Tia Rosa's kitchen" }
```

### Errors

| Status | When |
|---|---|
| `400` | Validation failed. `message` is a list of strings. |
| `401` | Not signed in |
| `404` | A `place` Geoapify doesn't know |
| `502`, `503` | Geoapify failed or is unavailable (see [Place search](#place-search-apiplaces)) |

### Behavior

- **Looked up on the server.** A `placeId` already on Yuji (`provider = 'geoapify'`, that `provider_place_id`) is returned without calling Geoapify. Otherwise the API calls place details, which gives the stable OSM ID, and stores the name (English when OSM has one), point, address, city, region, country and category Geoapify returns. The app's only say is `category`.
- **Deduplication.** Rows are unique on `(provider, provider_place_id)`, and the stored ID is the OSM ID whichever ID the app sent, so picking a place from autocomplete and from a map chip gives one row. Pins are never deduplicated.
- **First write wins.** If the row already exists, it's returned unchanged, including its `category`.
- **Concurrency.** If two requests create the same place at once, one hits the unique constraint and returns the row the other created.
- **Rows from before LOC-4** have `provider = 'mapbox'`. They're read like any other place (code checks `provider <> 'custom'`) until the staging cleanup re-resolves or deletes them; nothing creates new ones. The `locations_provider_check` constraint allows `geoapify`, `mapbox` and `custom` (migration `20261204120000_geoapify_provider`).

## Starting point of the pin map (app)

`choosePinStart` in `apps/mobile/src/lib/pin-start.ts`:

1. With location permission, where the device is (`expo-location`).
2. Without it, the trip's `destination` text, geocoded with `GET /api/places/geocode` (only used to move the map, never stored).
3. Then the place of the trip's latest post that has one.
4. Then the whole world. A story without a trip goes straight here.

The native screen is `components/location/drop-pin-sheet.tsx` with `pin-map.tsx` (react-native-maps). The web build has no map, so `pin-map.web.tsx` takes typed coordinates, starting from the same point.

## Seed data

`apps/api/prisma/seed.ts` seeds 16 real places (Lisbon, Sintra, Copenhagen, and Porto and Tokyo for the map) that match the seeded posts, each with a category. They're `geoapify` rows whose `provider_place_id`s are their real OSM IDs (Belém Tower is `w24341353`), so resolving one of them from search reuses the seeded row. It also seeds one pin Maya dropped, "Hidden cove below Praia da Ursa", on one of her Lisbon trip posts, rated 5.

## Follow-ups

- **Staging cleanup of `mapbox` rows.** Re-resolve each one through Geoapify, or delete the ones nothing uses; then a migration can drop `mapbox` from `locations_provider_check`. Runs against the shared staging database, so it's planned separately and run with the team's go-ahead.
- **Pins aren't checked.** A pin's name and point are whatever the user sent. That only affects their own post or story, since nobody else can attach it.
- **Hotel coverage** looked thin in Tokyo in the 2026-12-04 test. Watch for missing places once testers use it.

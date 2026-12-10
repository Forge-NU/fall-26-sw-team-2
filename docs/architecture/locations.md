# Locations: Place Search and the Resolve Endpoint

Status: Built
Issues: #37 (LOC-1), #94 (LOC-2, dropped pins), #46 (MAP-2, categories), #217 (LOC-4, Geoapify on the server), #261 (LOC-6, Google Places for points of interest), #262 (LOC-7, what's stored for Google places), #263 (LOC-8, live names and attribution)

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
| Place from search | A shared `locations` row, `provider = 'google'` (points of interest, LOC-6; only the place ID, coordinates and category are stored, see [Google places](#google-places-what-is-stored)) or `'geoapify'` (cities, countries and older rows). Two posts at the same place share it. | Yes | Yes | Yes | Yes, averaged over every post there |
| Dropped pin | Its own `locations` row, `provider = 'custom'`, used by one post or story | Yes | Yes, labeled with the typed name | No | Yes, the one post's rating |
| Custom name | `posts.custom_location_name` / `stories.custom_location_name`, no row | No | No | No | No |
| No location | Both columns `NULL` | No | No | No | No |

## Google places: what is stored

#262 (LOC-7). Google's terms allow keeping a place's **place ID** forever and its **latitude/longitude for up to 30 consecutive days**. Nothing else Google returns can be stored. So a `provider = 'google'` row has:

| Column | Google row |
|---|---|
| `provider_place_id` | Google's place ID |
| `latitude`, `longitude` | From Place Details, refreshed every 27 days; `NULL` if they couldn't be refreshed by day 30 |
| `coordinates_fetched_at` | When they were fetched (set on Google rows only) |
| `category` | Ours, mapped from Google's types when the row is created; the person can pick another then |
| `unavailable_at` | When Google answered `NOT_FOUND` for the place |
| `name`, `address`, `city`, `region`, `country_code`, `area` | Always `NULL` |

Check constraints (migration `20261210130000_google_storage`) enforce it: Google rows can't hold a name or address, every other row must have a name, only Google rows have `coordinates_fetched_at` and `unavailable_at`, and only a Google row may have no coordinates. Geoapify and custom rows are unchanged: Geoapify's terms allow storing, and pins are ours.

`LocationResponse.name` for a Google row is filled in live from Google when the API answers (#263 LOC-8); until then, and when Google can't be reached, it's "Place". `LocationResponse.latitude`/`longitude` are null for a Google place whose coordinates were cleared, and `unavailable: true` marks a place Google removed. Map pins (`PinnedLocation`) always have coordinates.

**Resolve.** A Google place ID already on Yuji returns its row with no Google call (dedup on `(provider, provider_place_id)`), unless its coordinates were cleared: then one Place Details call fetches them again. Otherwise one Place Details call with Essentials fields (`id,location,types`) creates the row. The app's `sessionToken` goes on that call, so it ends the search's autocomplete session.

**Refresh job.** `GoogleCoordinatesService` (`apps/api/src/locations/google-coordinates.ts`) runs at the end of the hourly cleanup task (`stories/cleanup.main.ts`, which gets `GOOGLE_PLACES_API_KEY` too):

1. Up to 200 Google rows a run whose coordinates are 27+ days old, oldest first, get one Essentials Place Details call each (`id,location,types`). 200 an hour covers 4,800 places a day.
2. `NOT_FOUND`: the row is kept so its posts still work, and `unavailable_at` is set. The app shows "Place no longer available" (LOC-8).
3. Google unavailable (daily cap, bad key): the run stops and the rest wait for the next hour. Three days of failed runs still leave room before day 30.
4. Then any Google coordinates 30+ days old are cleared (`NULL`). The place drops off the map and out of distance search; resolving it again fetches new ones.

Cost: one Essentials call per stored Google place a month (Place Details Essentials, 10,000 free a month, then $5 per 1,000).

## Google places: live names

#263 (LOC-8). Every response that includes a Google place gets its `name`, `address`, `city`, `region`, `countryCode` and `area` filled in from Google as it's sent: feed, trip and post pages, profiles, Saved, buckets, search, map pins and place sheets, and resolve.

- **One step for every endpoint.** `GooglePlaceNamesInterceptor` (`apps/api/src/locations/google-names.ts`, a global interceptor registered by `LocationsModule`) walks each response for `LocationResponse`-shaped objects with `provider = 'google'`, collects their distinct place IDs, and calls Place Details for each (`id,displayName,formattedAddress,addressComponents`, Pro), 10 at a time. Place Details has no batch endpoint.
- **No server cache.** Google's terms don't allow caching names or addresses (see [Cache](#place-search-apiplaces)), so each response asks again.
- **At most 50 places named per response** (`MAX_LIVE_NAMES`), in the order the response lists them; the rest show "Place". Feed, trip and saved pages are well under it. It's there for a zoomed-out map, which can return up to 300 pins.
- **Failures don't break screens.** If Google fails or the daily cap is hit, the place keeps "Place" and the response still goes out; the API logs how many fell back. A post with a Google place can't also have a custom name (a check on `posts`), so there's no other name to fall back to.
- **Removed places.** A place with `unavailable_at` (LOC-7) shows "Place no longer available", with no Google call.

**In the app.** TanStack Query keeps names in memory for the session, so going back and forth doesn't refetch. The saved cache on the phone (DATA-1 #254) never keeps Google content: `withoutGoogleContent` (`lib/query-persist-rules.ts`) replaces a Google place's name with "Place" and clears its address fields before saving, so after a cold start a Google place shows "Place" until the first refetch. `CACHE_SCHEMA` went to 2 so older saved caches are dropped.

**Calls per screen.** One Pro Place Details call per distinct Google place in the response:

| Screen | Calls |
|---|---|
| Feed page | Distinct Google places on the page's posts |
| Trip page, post page | Distinct Google places on the trip's posts, or 1 |
| Saved > Places, bucket | Distinct Google places on the page |
| Place sheet | 1 |
| Map | Distinct Google places among the pins in view, at most 50 |
| Place search (submit) | Autocomplete requests; the pick adds 1 Essentials call (resolve) or 1 Pro call (details) |
| Search (`GET /api/search`, LOC-9) | 1 Text Search IDs-only call (free) per request for All, Places or Posts, plus names for the Google places in the results |

These are counts from the code. Measure them against Google Cloud's usage report on staging once beta traffic is real, and compare with the estimate (about 165 Pro calls per active user a month, $50-170 a month at 50-90 users).

## Attribution

Google requires attribution next to its Places content wherever it's shown off a Google map. `components/location/place-attribution.tsx`:

- `PlaceAttribution sources={[...]}` shows the credit for each source: **Google Maps** for Google places, **Powered by Geoapify · © OpenStreetMap contributors** for Geoapify places.
- `GoogleMapsCredit` is Google's text attribution: "Google Maps", system sans-serif (Roboto on Android), regular weight, 12 sp, `#5E5E5E` on light and white on dark, one line, not translated. Google's policy allows the text form where space is limited, and prefers its logo where there's room. Swapping in the official logo needs the asset from Google's attribution kit.

Where it shows:

| Screen | Credit |
|---|---|
| Location picker results | Google, under the list |
| Map search "More places" | Google and/or Geoapify, by which results are listed; Google also for Yuji places from Google in the results |
| New trip destination search | Geoapify |
| New place's sheet, map category chips | Google |
| A Yuji place's sheet | By the place's provider, at the bottom of the sheet |
| Saved > Places, bucket | By the places listed, at the bottom of the list (Google's guide: near the top or bottom of the content, in the same container) |
| Post page | Google, under the place line |

Post tiles in grids show only photos (the place name is only in their accessibility label), so they don't carry the credit.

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

#217 (LOC-4), #261 (LOC-6). The app never calls a place provider and holds no provider key. Points of interest come from [Google Places API (New)](https://developers.google.com/maps/documentation/places/web-service/op-overview) with `GOOGLE_PLACES_API_KEY`; cities, countries and geocoding from [Geoapify](https://apidocs.geoapify.com) with `GEOAPIFY_API_KEY`. Locally both keys go in `apps/api/.env`; on staging they're the `yuji/staging/google-places` and `yuji/staging/geoapify` secrets. All endpoints need a signed-in user, so the quotas are spent on Yuji's users.

Why two providers: Google found the right place first in all 17 searches of a side-by-side test (2026-12-09: Chelsea High School, Ichiran in Tokyo, cafes in Hallstatt) where Geoapify missed several. But nothing Google returns can be stored except place IDs (and coordinates for 30 days), and a trip's destination is stored as text, so destination search stays on Geoapify, whose terms allow storing.

| Endpoint | Provider call | Returns |
|---|---|---|
| `GET /api/places/autocomplete?q=` (`scope=poi`, the default) | Google `places:autocomplete` | Up to 8 `PlaceSuggestion`s, points of interest only, with `latitude`/`longitude` null (Google's autocomplete has no coordinates) |
| `GET /api/places/autocomplete?q=&scope=area` | Geoapify `/v1/geocode/autocomplete` | Up to 8 cities, regions and countries, with coordinates |
| `GET /api/places/details?id=` | Google Place Details for a Google place ID; Geoapify `/v2/place-details` for an OSM or Geoapify ID | A `ProviderPlace`, `404` if the provider doesn't know it |
| `GET /api/places/category?category=&west=&south=&east=&north=` | Google `places:searchNearby` | Up to 20 `ProviderPlace`s of one category in the box, for the map's category chips. A box across the antimeridian gets none. |
| `GET /api/places/geocode?q=` | Geoapify `/v1/geocode/search` | `{ point }`: where a trip's destination is, its kind and country, or `null`. Never stored. |

`placeProviderOf` (`apps/api/src/places/google-mapping.ts`) tells the IDs apart: an OSM ID (`n`, `w` or `r` then digits) or 16-256 hex characters is Geoapify's, anything else URL-safe is Google's (`ChIJ...`).

**Autocomplete scope.** A poi search sends Google a location bias: the map's viewport (`west`, `south`, `east`, `north`) as a rectangle if sent, else the circle (`latitude`, `longitude`, `radiusKm`, capped at Google's 50 km), else only the country (`includedRegionCodes`). It's a bias, not a filter: nearby places rank first, but "Ichiran" typed in Boston still finds Tokyo's, which Geoapify needed a hard filter for. Results that are areas rather than places (`locality`, `country`, `route`...) are dropped, since `scope=area` covers those and the map search asks for both. `category` keeps only that category's places (the map search's chips). `scope=area` is New trip's destination search: Geoapify's `type` takes one value, so it asks for countries, states and cities and merges them by Geoapify's importance.

**Sessions.** Every keystroke of one search sends the same `sessionToken` (a UUID from the app, `usePlaceSearch`), and so does the call that ends it: `GET /api/places/details` from the map, or `POST /api/locations/resolve` from the location picker. Google then bills the search as one session. A search abandoned without a pick is billed per request.

Where the app scopes:

- **Location picker** (`lib/search-area.ts`): the trip's destination, geocoded. A country searches the whole country, a region 250 km around it, a city or anything else 60 km. Then the trip's latest post with a place, then where the device is (only if permission was already given), else unscoped.
- **Map search**: the map's viewport. Without a category chip it also asks for areas, listing up to 3 cities or countries under the points of interest, so a search can move the map elsewhere.

**Field masks and cost.** Every Google call names its fields (`X-Goog-FieldMask`), and the most expensive field asked for prices the whole call. `displayName` is the only Pro field Yuji asks for; everything else is Essentials (`id`, `formattedAddress`, `addressComponents`, `location`, `types`). Fields like `primaryType` or `businessStatus` would make a call Pro on their own, so they're left out. Prices on 2026-12-09, per month:

| Call | SKU | Free | Then, per 1,000 |
|---|---|---|---|
| Autocomplete request | Autocomplete Requests | 10,000 | $2.83 |
| Place Details (`displayName` + Essentials) | Place Details Pro | 5,000 | $17 |
| Nearby Search (category chips) | Nearby Search Pro | 5,000 | $32 |
| Text Search, `places.id` only (`GET /api/search`, LOC-9) | Text Search Essentials (IDs Only) | Unlimited | $0 |

Google's pricing page says a session that ends in a Place Details call with Pro fields is billed as Place Details Enterprise + Atmosphere ($25 per 1,000 after 1,000 free) instead. Check the usage report in Google Cloud against these numbers once beta traffic is real.

**Place IDs.** Google's place ID is stable: the one autocomplete returns is the one a row stores, so the map search hides a Google suggestion that's already a Yuji place by comparing IDs (`lib/search/world-places.ts`). Geoapify's `place_id` isn't stable across its endpoints (autocomplete, place details and places each return a different one for Tivoli), so for Geoapify the ID a row stores is the OpenStreetMap type and ID when there is one: `w314752241` is way 314752241 (`n` node, `r` relation), otherwise Geoapify's `place_id`. Geoapify suggestions are matched to Yuji places by name and distance (same name within 200 m).

**Area.** For Google places, `googleAreaOf` takes the neighbourhood or sublocality from `addressComponents`, else the street and number. For Geoapify, `areaOf` in `geoapify-mapping.ts` sets `locations.area` (`LocationResponse.area`, #136 BUCKET-1): the most local named area Geoapify gives (`suburb`, `quarter`, `neighbourhood`, `district`), else its `street` field, written as the address writes it when the address's first part names that street ("R. de Belém 84-92"), else the street and `housenumber`. The street never comes from the address text alone, so a postcode line like "1100-148 Lisboa" can't become the area. Anything that only repeats the name or the city is skipped. Bucket and Saved > Places rows show it under the name. It's null for dropped pins and when Geoapify has none. Rows resolved before it existed get it the next time they're resolved: the one field resolve changes on an existing row, from one Geoapify details call (if that fails, the place still resolves without it).

**Categories.** `categoryFromGoogle` in `apps/api/src/places/google-mapping.ts` maps Google's place types onto the four, first rule wins: lodging types are hotels; restaurants (any `*_restaurant`), cafes, bakeries, bars and pubs are food; museums, galleries, landmarks and monuments are sightseeing; amusement and water parks, zoos, aquariums, stadiums, nightclubs, beaches and the like are activities; tourist attractions, parks and places of worship are sightseeing. `GOOGLE_CATEGORY_TYPES` lists what each chip asks Nearby Search for (checked against the API on 2026-12-09; `place_of_worship` isn't accepted there, so churches go in as `church`). `categoryFromGeoapify` in `geoapify-mapping.ts` does the same for Geoapify rows: `accommodation` is hotels; `catering` and `commercial.food_and_drink` are food; museums and culture are sightseeing; the rest of `entertainment`, `sport`, beaches, nightlife and `leisure` are activities; `tourism`, heritage, places of worship, historic buildings and parks are sightseeing.

**Cache.** Nothing Google returns is cached on the server. Google's terms (Maps Platform Terms 3.2.3, and the Places policies page) allow caching or storing content "only as expressly permitted", and the only exceptions are place IDs (indefinitely) and coordinates (up to 30 consecutive days). Names and addresses have no time-limited exemption, so even a short cache isn't allowed. Successful Geoapify responses are cached in memory for a day (`TtlCache`, at most 5,000 entries per API task), keyed on the path and params; Geoapify's terms allow storing and caching.

**Limits and errors.** Each client counts its requests per UTC day in memory and stops at a cap: `GOOGLE_PLACES_DAILY_LIMIT` (default 1,500) and `GEOAPIFY_DAILY_LIMIT` (default 2,500, under the 3,000 free credits). Google Cloud also has a daily quota on Places API (New) and a budget alert, set by whoever owns the Google Cloud project. No key, the daily cap reached, or the provider answering `401`, `403` or `429` (Geoapify also `402`): `503` "Place search is unavailable". A timeout (8 s) or other failure: `502`. Keys are never logged or returned; Google's goes in a header, and its logs leave out place IDs and session tokens.

**Attribution.** See [Attribution](#attribution). For Geoapify places `components/location/place-attribution.tsx` shows "Powered by Geoapify · © OpenStreetMap contributors", linked, under place search results (location picker, New trip, map search) and a new place's sheet, and on the map while it shows places from search.

## `POST /api/locations/resolve`

Auth: signed in (`ClerkAuthGuard`). Otherwise `401`.

Finds the `locations` row for a place from search, creating it from the provider's place details if needed (Google for a Google place ID, Geoapify otherwise). For a dropped pin, always creates a new row owned by the caller. For a custom name, it validates the name and returns it without writing anything.

### Request

Place from search: only its ID, from autocomplete, the category chips or details. The API looks up the name, point and address itself, so the app can't put made-up data on a shared row.

```json
{ "kind": "place", "placeId": "n398922337", "category": "food" }
```

| Field | Required | Rules |
|---|---|---|
| `kind` | Yes | `place`, `pin` or `custom` |
| `placeId` | For `place` | A Google place ID, an OSM ID (`n`, `w` or `r` then digits) or a Geoapify `place_id` (16 to 256 hex characters) |
| `sessionToken` | No, `place` only | The Google autocomplete session the place was picked from (see [Sessions](#place-search-apiplaces)); the details call that creates the row ends it |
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
| `404` | A `place` the provider doesn't know |
| `502`, `503` | The provider failed or is unavailable (see [Place search](#place-search-apiplaces)) |

### Behavior

- **Looked up on the server.** A `placeId` already on Yuji (`provider = 'google'` for a Google place ID, else `'geoapify'`, and that `provider_place_id`) is returned without calling the provider. Otherwise, for a Google place ID the API calls Google's Place Details and stores the row under `provider = 'google'`. For a Geoapify ID the API calls place details, which gives the stable OSM ID, and stores the name (English when OSM has one), point, address, city, region, country and category Geoapify returns. The app's only say is `category`.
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

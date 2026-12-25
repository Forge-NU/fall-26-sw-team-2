# Locations: Place Search and the Resolve Endpoint

Places shared by posts, stories, the map and search: place search (`/api/places/*`) and the endpoint that turns a picked place into something a post can reference. Product rules are in [`mvp-decisions.md`](../product/mvp-decisions.md#locations) (DOC-1); if this doc disagrees, DOC-1 wins.

Code: `apps/api/src/locations/` and `apps/api/src/places/`. Table: `apps/api/prisma/models/location.prisma`. Types: `apps/shared-types/src/locations.ts`.

## How a location gets onto a post

1. The app searches with `GET /api/places/autocomplete`. The user taps a result, or types a name search doesn't know and picks **Drop a pin** or **Just the name**.
2. The app sends it to `POST /api/locations/resolve`: for a place, only its `placeId`.
3. The app creates the post or story with `locationId` (a place or pin), `customLocationName` (a custom name), or neither.

| Kind | Stored as | On the map and in radius search | Place search | Rated |
|---|---|---|---|---|
| Place from search | A shared `locations` row, `provider` `google` (points of interest) or `geoapify` (cities, countries, older rows). Posts at the same place share it. | Yes | Yes | Yes, averaged over every post there |
| Dropped pin | Its own row, `provider = 'custom'`, used by one post or story | Yes, labeled with the typed name | No | Yes, the one post's rating |
| Custom name | `custom_location_name` on the post or story, no row | No (no coordinates) | No | No |
| No location | Nothing | No | No | No |

Rows with `provider = 'mapbox'` predate Geoapify. Code treats anything but `custom` as a shared place; nothing creates new `mapbox` rows.

## Google places: what is stored

Google's terms allow keeping a place's **place ID** indefinitely and its **latitude and longitude for up to 30 consecutive days**. Nothing else Google returns may be stored or cached, on the server or on the phone.

So a `google` row holds the place ID, coordinates, when they were fetched, our own category, and when Google stopped knowing the place. Its name, address, city, region, country and area are always null, which database check constraints enforce (migration `20261210130000_google_storage`). Geoapify and custom rows can be stored in full: Geoapify's terms allow it, and pins are ours.

In responses, a Google place is named "Place" until the [live name](#google-places-live-names) is filled in. Coordinates are null once cleared, and `unavailable: true` marks a place Google removed. Map pins always have coordinates.

**Refresh job** (`apps/api/src/locations/google-coordinates.ts`), run by the hourly cleanup task (`stories/cleanup.main.ts`, which therefore gets the Google key too):

1. Coordinates 27 or more days old are fetched again, oldest first, a batch per run, with one Essentials Place Details call each. Starting at day 27 leaves three days of failed runs before the limit.
2. `NOT_FOUND`: the row is kept so its posts still work, and marked unavailable ("Place no longer available").
3. Google unavailable (daily cap, bad key): the run stops and the rest wait for the next one.
4. Coordinates 30 or more days old are cleared. The place drops off the map and out of distance search until someone resolves it again.

## Google places: live names

Every API response that includes a Google place gets its `name`, `address`, `city`, `region`, `countryCode` and `area` from Google as it is sent. `GooglePlaceNamesInterceptor` (`apps/api/src/locations/google-names.ts`) is global and finds `LocationResponse`-shaped objects, so a new endpoint gets names by returning that shape.

- **No server cache**, because the terms don't allow one. Each response asks again, one Pro Place Details call per distinct place (there is no batch endpoint).
- **A response names at most `MAX_LIVE_NAMES` places**; the rest show "Place". This bounds the cost of a zoomed-out map.
- **Failures don't break screens.** If Google fails or the daily cap is hit, the place stays "Place" and the response still goes out.
- **Removed places** show "Place no longer available", with no Google call.
- **On the phone**, names may live in memory for the session, but nothing saved to disk may keep Google content. The saved query cache strips it (`withoutGoogleContent`, `apps/mobile/src/lib/query-persist-rules.ts`); anything else that persists a `LocationResponse` must too.

## Attribution

Google requires attribution next to its Places content wherever it is shown off a Google map, near the top or bottom of the content in the same container. Use `apps/mobile/src/components/location/place-attribution.tsx`:

- **Google Maps** (`GoogleMapsCredit`) for Google places. Google's policy allows this text form where space is limited and prefers its logo where there is room; the logo needs the asset from Google's attribution kit.
- **Powered by Geoapify · © OpenStreetMap contributors**, linked, for Geoapify places.

Post tiles in grids show only photos (the place name is only in their accessibility label), so they carry no credit.

## Dropped pins

For a spot search doesn't list (a hidden beach, a trailhead, a friend's rooftop). The user types the name, taps **Drop a pin**, and pans a map under a fixed pin.

- **Never merged.** Every pin is a new row, even at the same name and coordinates. Two people's "secret beach" aren't the same place.
- **One owner, one use.** Only the user who dropped a pin can attach it, and only to one post or story; anything else is a `400`. The check runs inside the post or story transaction with the pin row locked, so two requests can't both take it. Places from search aren't locked, since that would serialize every post at a popular place (`apps/api/src/locations/custom-locations.ts`).
- **Deleted with its post or story**, including by cascade (trip or account deleted), story expiry, or a post's location being changed or removed. A database trigger does it (migration `20261112120000_custom_location_pins`) so cascades that never reach the app are covered. Places from search are never deleted.
- **Unused pins** (composer abandoned) are deleted by the hourly cleanup job after 24 hours, and immediately on account deletion. A post draft retried after that gets `Location not found`, and the app drops the same pin again.
- **Public.** A pin is as public as its post or story. The app shows "Anyone can see this pin." before Confirm.
- **Search and map.** Radius filters include pins. Place results exclude them, since a pin is a personal spot. On the map a pin is like any place ([`map.md`](map.md)).
- **Not checked.** A pin's name and point are whatever the user sent; only their own post or story can use it.

## Place search: `/api/places/*`

The app never calls a place provider for search and holds no search key. Points of interest come from [Google Places API (New)](https://developers.google.com/maps/documentation/places/web-service/op-overview) (`GOOGLE_PLACES_API_KEY`); cities, countries and geocoding from [Geoapify](https://apidocs.geoapify.com) (`GEOAPIFY_API_KEY`). Locally both go in `apps/api/.env`; staging reads them from Secrets Manager (`infra/lib/config.ts`). All endpoints need a signed-in user, so quotas are spent only on Yuji's users.

Why two: in a side-by-side test Google's points of interest were clearly better, but a trip's destination is stored as text, which Google's terms don't allow, so destinations stay on Geoapify ([DOC-1](../product/mvp-decisions.md#locations)).

| Endpoint | Provider | Notes |
|---|---|---|
| `GET /api/places/autocomplete?q=` (`scope=poi`, default) | Google | Points of interest only. No coordinates. |
| `GET /api/places/autocomplete?q=&scope=area` | Geoapify | Cities, regions and countries, most important first |
| `GET /api/places/details?id=` | By ID shape (`placeProviderOf`) | `404` if the provider doesn't know it |
| `GET /api/places/category` | Google Nearby Search | One category in a map box, for the map's chips. None across the antimeridian. |
| `GET /api/places/geocode?q=` | Geoapify | Where a trip's destination is, or `null`. Never stored. |

**Scope is a bias, not a filter.** A poi search biases Google to the map's viewport, else a circle, else a country. Nearby places rank first, but a name typed exactly is still found far away.

Where the app scopes:

- **Location picker** (`apps/mobile/src/lib/search-area.ts`): the trip's destination, then the trip's latest post with a place, then the device (only if permission was already given), else unscoped.
- **Map search**: the map's viewport. Without a category chip it also asks for a few areas, so a search can move the map elsewhere.

**Sessions.** Every keystroke of one search sends the same `sessionToken`, and so does the details or resolve call for the pick, so Google bills one session. A search abandoned without a pick is billed per request.

**Field masks and cost.** Every Google call names its fields, and the most expensive field prices the whole call. `displayName` is the only Pro field Yuji asks for; adding fields such as `primaryType` or `businessStatus` would raise a call to Pro. Prices on 2026-12-09, per month:

| SKU | Used for | Free | Then, per 1,000 |
|---|---|---|---|
| Autocomplete Requests | Autocomplete | 10,000 | $2.83 |
| Place Details Essentials | Resolve and coordinate refresh | 10,000 | $5 |
| Place Details Pro | Live names | 5,000 | $17 |
| Nearby Search Pro | Category chips | 5,000 | $32 |
| Text Search Essentials (IDs only) | [`GET /api/search`](search.md#google-places) | Unlimited | $0 |

Resolving a new Google place costs an Essentials call, plus a Pro call to name it in the response. Google's pricing page says a session ending in a Pro Place Details call is billed at a higher Enterprise + Atmosphere rate; check the usage report in Google Cloud.

**Place IDs.** Google's place ID is stable. Geoapify's `place_id` differs between its endpoints, so a Geoapify row stores the OpenStreetMap type and ID (`w314752241`) when there is one. The app therefore matches Google suggestions to Yuji places by ID, and Geoapify ones by name and distance (`apps/mobile/src/lib/search/world-places.ts`).

**Area and category** are derived from provider data in `google-mapping.ts` and `geoapify-mapping.ts`. Area is the neighbourhood or street without the city, shown on bucket and saved rows. Geoapify's street never comes from address text alone, so a postcode line can't become the area.

**Cache.** Nothing Google returns is cached on the server (Maps Platform Terms 3.2.3 allow only what is [stored above](#google-places-what-is-stored)). Successful Geoapify responses are cached in memory for a day, which their terms allow.

**Limits and errors.** Requests are rate limited per user (`common/throttling/throttle.ts`), and each provider client stops at a daily cap (`GOOGLE_PLACES_DAILY_LIMIT`, `GEOAPIFY_DAILY_LIMIT`) so a busy day or a loop degrades instead of running up a bill. Google Cloud also has its own daily quota and budget alert. No key, cap reached, or a key or quota refusal from the provider: `503` "Place search is unavailable". Timeout or other failure: `502`. Keys are never logged or returned, and Google logs leave out place IDs and session tokens.

## `POST /api/locations/resolve`

Signed in only. Finds or creates the `locations` row for a place, creates a new pin owned by the caller, or validates a custom name without writing anything. Always `200`, whether or not a row was created.

- **A place is only its ID** (plus an optional `category` and `sessionToken`). The API looks up the rest, so the app can't put made-up data on a shared row. Extra or unknown fields are a `400` for every kind.
- **Names** (custom and pin) are trimmed, non-empty and at most 100 code points, as Postgres counts them.
- **Category** applies only when the request creates the row, so a place's category never changes afterwards. A place defaults to the one mapped from the provider's.
- **Deduplication.** A place is unique on `(provider, providerPlaceId)`, and a known one is returned without a provider call. First write wins, including in a concurrent create. Pins are never deduplicated.
- **Two exceptions change an existing row**: a Google place whose coordinates were cleared has them fetched again, and a Geoapify row with no area gets one. Both are best effort.
- `created_by` is never returned.

Errors: `400` validation, `401` signed out, `404` the provider doesn't know the place, `502`/`503` as in [place search](#place-search-apiplaces).

## Starting point of the pin map (app)

`choosePinStart` (`apps/mobile/src/lib/pin-start.ts`): the device location if permitted, else the trip's geocoded destination (only to move the map, never stored), else the trip's latest post with a place, else the whole world. The web build has no map and takes typed coordinates.

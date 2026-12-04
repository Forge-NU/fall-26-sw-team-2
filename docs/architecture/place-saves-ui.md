# Save a place (#139)

The + or check beside a place from search opens one shared Save place sheet.
The button appears on trip place headings, post detail, search results,
Around rows and the map place sheet. Custom locations have no save button.
A new place from search is resolved to a location ID before the sheet opens.

## Save sheet

My places and Planning trips use the shared + and check buttons. The sheet
stays open after each tap. Checkmarks and trip place counts update straight
away; a failed request restores them and shows an error toast. A Bucket
entry can be removed by its adder or the trip owner.

New trip closes the sheet and opens the trip composer. With no Planning
trips, a short explanation and New trip provide the next step; My places
remains available.

## Saved places

Saved > Places reads the API through `useInfiniteList`, replacing the old
in-memory store. It has pagination, pull to refresh, skeletons, an empty
state and retry for failed loads.

Swipe left to reveal Remove (`components/ui/swipe-row.tsx`, shared with the trip Bucket). The Undo toast saves the place again through
the same POST endpoint. VoiceOver also exposes Remove from saved on the row.
Background updates do not start the pull-to-refresh animation.

Tapping a place opens its map sheet and clears the previous map search,
filters sheet and result preview.

## Data and remaining integration

Personal saves use the live #135 endpoints (`api/places.ts`). The + reads the
location's `savedByMe` flag, with cached changes after a save; it does not
make a saved-in request for every row. API contracts are in
[shared-trips.md](shared-trips.md#saved-places-135-place-1-built).

Bucket operations and saved-in still depend on #136. In normal (`auto`)
mode, the sheet loads personal saves and Planning trips separately and hides
trip save controls with an explanation. After #136 lands, enable
`BUCKET_LIVE` in `api/bucket.ts` and check the real endpoints, including
changes made by another member. Place subtitles use `area` when supplied,
otherwise city, address or region.

## Testing

Run from `apps/mobile`:

```sh
npm run test:ui
npm run lint
npm run typecheck
```

These checks pass. Tests cover optimistic changes, rollback, duplicate taps,
Undo, Bucket permissions, paging and account-cache clearing during a request.
Saved-place API tests also pass against local Postgres, including reading
saves after restarting the backend application. Those tests use a test
authentication guard rather than Clerk sign-in.

To try the full mock flow:

```sh
EXPO_PUBLIC_API_MOCKS=all npm start
```

Tested on an iPhone in Expo Go with mocks: My places, trip checkmarks and
counts, New trip, swipe Remove/Undo and Saved-to-Maps navigation. The Undo
spacing fix was retested on the phone.

Design: CREATE-14, SAVED-03a/b/c, SAVED-04c, MAP-03a and MAP-04 in
[Yuji v2](https://www.figma.com/design/lhTYsgTRqh6Rhh2kBBCdvZ?node-id=64-1845).

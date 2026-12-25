# Save a place

The + or check beside a place from search opens one shared Save place sheet
(`apps/mobile/src/components/saved/`). Custom locations have no save button. A
new place from search is resolved to a location ID only when its button is
tapped, before the sheet opens. The endpoints and their permissions are in
[shared-trips.md](shared-trips.md).

## Save sheet

My places and Planning trips use the same + and check buttons. The sheet stays
open after each tap. Checkmarks and trip place counts update straight away; a
failed request restores them and shows an error toast. A Bucket entry can be
removed by its adder or the trip owner.

New trip closes the sheet and opens the trip composer. With no Planning trips, a
short explanation and New trip give the next step; My places stays available.

## Saved places

In Saved > Places, swipe left to reveal Remove
(`components/ui/swipe-row.tsx`, shared with the trip Bucket). The Undo toast
saves the place again, and VoiceOver exposes Remove from saved on the row.
Background updates don't start the pull-to-refresh animation. Tapping a place
opens its map sheet and clears the previous map search.

## Data

The button reads the location's `savedByMe` flag (saved to My places or in a
bucket of one of your trips), plus cached changes after a save, so rows make no
request each. The sheet itself asks which buckets hold the place.

Design: CREATE-14, SAVED-03a/b/c, SAVED-04c, MAP-03a and MAP-04 in
[Yuji v2](https://www.figma.com/design/lhTYsgTRqh6Rhh2kBBCdvZ?node-id=64-1845).

# Maps and search

Background: [map.md](../../architecture/map.md),
[search.md](../../architecture/search.md),
[locations.md](../../architecture/locations.md).

## Get there

The **Maps** tab. You see the map, a search field, filter chips ("Friends",
"Near me", "Food", "Hotels" and more) and a card at the bottom such as "Around
Porto, 24 travel logs from friends".

The first visit asks for location. If it is denied, the app shows "Location is
off" with "Not now" and "Open Settings"; "Not now" returns to a working map.

## Search for a place

1. Tap "Search people, places, trips and posts". Result chips appear: All,
   People, Places, Trips, Posts.
2. Type `kyoto`. Under "More places" you get "Kyoto, Japan".
3. Tap it. The search closes, the map moves to Kyoto and the card reads "Around
   here, No travel logs from friends here yet".

## Traps

- The location prompt and the "Location is off" message cover the map and
  swallow taps until you close them.
- Expo Go always draws Apple's map. Google's map needs a
  [development build](../verification-simulator.md#development-build).

## Not checked

Tapping a pin or the bottom card, the place sheet, the filter chips, "Near me"
with location allowed, and results in the People, Trips and Posts chips.

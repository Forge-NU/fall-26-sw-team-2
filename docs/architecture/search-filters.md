# Search filters

How the Map tab's search keeps state. The API, its filters and the controls are
in [search.md](search.md).

## Search and filters

- Selections stay set when switching tabs. A filter that doesn't apply to a tab
  is hidden and left out of its request.
- Closing search resets the tab and filters. Opening a result and coming back,
  or tapping a map pin mid-search, keeps them.
- Requests wait for typing to pause, and a late response for an old query is
  never shown. While the same search is refined (typing or deleting at the end,
  same tab and filters), the last results stay up until the new ones arrive;
  anything else shows the loading state (`apps/mobile/src/hooks/use-search.ts`,
  `src/lib/search/search-view.ts`).
- Following someone from a result uses the same logic as profiles (`useFollow`),
  which also updates the cached search results.

## Testing

`EXPO_PUBLIC_API_MOCKS=all npm run start`, from `apps/mobile`, runs against the
mock search; `none` uses the real API.

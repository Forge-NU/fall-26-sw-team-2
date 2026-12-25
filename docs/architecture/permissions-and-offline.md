# Permissions and offline state

Denied photo, camera and location requests use the same system alert with Open Settings and Not now (`apps/mobile/src/lib/permission-alert.ts`). Dismissing it leaves the current screen usable.

`ConnectivityProvider` connects NetInfo to React Query's `onlineManager`, shows `OfflineBanner` while offline, and checks again when the app returns to the foreground.

- Likes, saves (including places) and follows update optimistically and wait for a connection before sending. A request interrupted by a confirmed connection loss retries after reconnecting. Server errors roll back as usual.
- Other actions, such as uploads, don't join this queue.
- Pending actions are held in memory, so they don't survive an app restart.
- Signing out or changing accounts cancels them and stops their responses updating the next account's cache.
- Mocks follow the same rules.

## Verification

Run `npm run test:ui`, `npm run lint` and `npm run typecheck` in `apps/mobile`.

Device checks: deny each permission and try Open Settings; turn off Wi-Fi and cellular data after loading the app, change a like, save or follow, then reconnect and check that it syncs.

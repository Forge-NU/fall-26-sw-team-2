# Permissions and offline state (#183)

Denied photo, camera and location requests use the same system alert with
Open Settings and Not now. The photo pickers cover story creation, profile
photos and post photos. Maps and drop-a-pin use the location alert. Dismissing
the alert leaves the existing screen available.

`ConnectivityProvider` connects NetInfo to React Query's `onlineManager` and
shows `OfflineBanner` while the device is offline. It checks connectivity
again when the app returns from Settings or the background.

Likes, saves and follows update optimistically and wait for a connection
before sending. A request interrupted by a confirmed connection loss retries
after reconnecting. Server errors still use the existing rollback and error
handling. Other actions, such as uploads, do not join this queue.

Pending actions are held in memory, so they do not survive an app restart.
Signing out or changing accounts cancels pending actions from the old session
and prevents their responses from updating the next account's cache. Mock
likes, saves and follows follow the same connectivity rules.

## Verification

Run `npm run test:ui`, `npm run lint` and `npm run typecheck` in `apps/mobile`.
Tests cover denied permissions, opening Settings, duplicate alerts, offline
actions, reconnecting, connection loss during a request and account changes.

Device checks: deny each permission and try Open Settings; disable Wi-Fi and
cellular data after loading the app, change a like, save or follow, then
reconnect and check that it syncs. Tested on iPhone in Expo Go: denied permissions, Open Settings, the offline banner, and likes, saves and follows across disconnect and reconnect.

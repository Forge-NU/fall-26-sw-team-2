# Checking a change in the iOS Simulator

Part of [verification](verification.md). For how to reach each feature, see the [feature map](features/README.md). iOS only. Run Metro and the API with the commands below, from `apps/mobile` and `apps/api`; [mobile-dev-setup.md](mobile-dev-setup.md) covers first-time setup.

## Expo Go or a development build?

| Use | When |
|---|---|
| **Expo Go** (default) | The change is JavaScript only: screens, components, styles, hooks, API calls. Fast, no native build. |
| **Development build** | You added or upgraded a package with native code, changed `app.config.ts` / `app.json` plugins or permissions, or the thing you're checking only exists natively: Google's map (Expo Go always shows Apple's map), or any module Expo Go doesn't bundle. |

Never edit `apps/mobile/ios/` by hand; it's a gitignored prebuild that `npx expo run:ios` regenerates from config.

## Expo Go with mocks (the usual path)

`EXPO_PUBLIC_API_MOCKS=all` makes every endpoint return mock data and signs in as the mock user, skipping Clerk, so no API, database or password is needed.

1. `cd apps/mobile && EXPO_PUBLIC_API_MOCKS=all npx expo start --go --ios --port 8084`. This starts Metro with mocks and opens the app in Expo Go on the booted simulator (installing Expo Go if needed).
2. If the app isn't showing, open `exp://127.0.0.1:8084` on the simulator (`xcrun simctl openurl booted exp://127.0.0.1:8084`).
3. Fast Refresh usually picks up edits. If the old UI still shows, reload, or restart with `--clear` to drop Metro's cache.

Port in use? Metro may already be running there. Reuse it rather than starting a second one.

## Against the local API

When the change is the mobile side of a new endpoint and you want the real request path:

1. Postgres: `docker compose -f apps/api/docker-compose.yml up -d --wait` and `cd apps/api && npx prisma migrate deploy` (uses `DATABASE_URL` from `apps/api/.env`).
2. Start the API with `cd apps/api && npm run start:dev`, then Metro with `cd apps/mobile && EXPO_PUBLIC_API_URL=http://localhost:3000 npm start -- --port 8083 --clear`.
3. This path signs in through Clerk. A coding agent never types a password or code: it asks a person to sign in on the simulator, or falls back to mocks. Mock mode `none` (`EXPO_PUBLIC_API_MOCKS=none`) forces every endpoint to the real API, to try one before marking it `live`.

## Development build

1. Make sure `GOOGLE_MAPS_IOS_API_KEY` is in `apps/mobile/.env` or the shell (check with `grep -c GOOGLE_MAPS_IOS_API_KEY apps/mobile/.env`; never print the value). Without it the map is blank.
2. Build and install: `cd apps/mobile && npx expo run:ios --no-bundler` (in the background; first builds take 5-15 minutes).
3. Start Metro with `npm run start:dev-client -- --port 8081` (prefix `EXPO_PUBLIC_API_MOCKS=all` for mocks), then open the built app on the simulator.

If the build fails on pods or a missing module, `npx expo prebuild --clean --platform ios` then build again. Report a build you couldn't get working rather than quietly falling back to Expo Go for something Expo Go can't show.

## Appearance, motion and logs

- Toggle dark mode with `xcrun simctl ui booted appearance dark` (or `light`). Reduce Motion lives in Settings > Accessibility > Motion.
- Metro's output shows bundling errors and `console` logs; red-box errors appear on screen.

## Clean up

Stop the servers you started when you're done. Leave the simulator booted.

# Releases and PR previews

Every PR merged into `main` is a release, starting at **v0.0.1**. Every PR that
changes the app gets a preview reviewers can open on their phone in **Expo Go**
before it merges.

## Versions

Versions live in git tags (`v0.0.1`, `v0.0.2`, …). Nothing is committed to bump them.

- Every PR needs exactly one release label. The **Release label** check fails until it
  has one:
  - `release:patch` for most changes (v0.0.1 → v0.0.2)
  - `release:minor` for a minor bump (v0.0.7 → v0.1.0)
  - `release:major` for a major one (v0.4.2 → v1.0.0)

  Add it from the PR's sidebar (**Labels**) or with
  `gh pr edit <number> --add-label release:patch`.
- While a PR is open, the **Release** section of its description shows the version it
  will release. It's worked out again at merge time, in case other PRs merge first.
- When the merge lands on `main`, the `Release` workflow tags that commit, reads the
  label from the PR it came from, publishes a GitHub release with generated notes, and
  comments the release link on the PR. Commits pushed to `main` without a PR aren't
  released.

The workflows are `.github/workflows/pr-version.yml` and `release.yml`. The version
logic is `.github/scripts/next-version.mjs`, which has tests next to it.

## App previews

`.github/workflows/app-preview.yml` runs on every PR that changes `apps/mobile/`,
`apps/shared-types/` or the root `package-lock.json`, drafts included. It publishes the
PR's JavaScript as an EAS Update on its own branch (`pr-<number>`) and adds an
**Expo Go preview** section with a QR code to the PR description. Install
[Expo Go](https://expo.dev/go) and scan the code with your phone's camera. A new push
replaces it within a couple of minutes.

- **Environment variables:** the update is built on GitHub's runner, not your
  computer, so it never sees your `.env`. `EXPO_PUBLIC_*` values come from the EAS
  `preview` environment (expo.dev → the `yuji` project → Environment variables) and are
  baked in when the update is published. After changing one, push to the PR or re-run
  its "Expo Go preview" job.
- **Cost:** free. It uses no builds, and EAS Update is included in Expo's free plan
  (1,000 monthly active users, unlimited updates).
- **No web preview:** there used to be one on EAS Hosting, but the free plan allows
  only 5 hosting aliases and this is a mobile app, so it was removed.
- **Limits:** Expo Go only runs apps whose native modules ship inside it. All of ours do
  today. If a PR adds a library with its own native code, that PR's preview won't
  open in Expo Go; check a new library against Expo Go first
  (`node_modules/expo/bundledNativeModules.json` lists what's included).
- **Until `EXPO_TOKEN` is set**, the workflow skips itself with a notice instead of
  failing.

## TestFlight builds

TestFlight builds are real native builds signed with the team's Apple Developer
account. They use the `testflight` profile in `eas.json`: store distribution, the EAS
`preview` environment (so they point at staging, like the previews), and their own
`testflight` update channel. The version stays `0.0.1`; EAS counts the build number up
remotely.

**Cut a build** (run from `apps/mobile`):

```bash
npx eas-cli@latest build -p ios --profile testflight
npx eas-cli@latest submit -p ios --profile testflight --latest
```

The first build asks you to sign in with the Apple ID on the developer account and lets
EAS create the distribution certificate and provisioning profile. EAS stores them; none
of it is committed. `eas submit` uploads the build to App Store Connect, where it shows
up under TestFlight after processing (about 15–30 minutes). `ios.config.usesNonExemptEncryption`
is `false` in `app.json`, so builds don't stop at "Missing Compliance".

**Ship a JavaScript-only fix without a new build:** publish an EAS Update to the build's
channel. It reaches installed builds with the same runtime version (`appVersion`, so
every `0.0.1` build) on their next launch or two.

```bash
npx eas-cli@latest update --channel testflight --environment preview --message "Fix ..."
```

A change that adds or upgrades native code (a new library with native modules, an
`app.json` plugin or permission change) needs a new build instead.

**Testers**
- Internal testers (the team): add each person in App Store Connect → Users and
  Access, then to the internal group under TestFlight. They can install as soon as a
  build is processed. There's no review.
- External testers (a public link): the first build in an external group goes through
  Beta App Review, usually within a day. It needs the test information filled in
  (beta description, feedback email, privacy policy URL) and a reviewer demo account
  (see [App Review demo account](#app-review-demo-account)).

## App Review demo account

Beta App Review (external testers) and App Store review sign in with an account we give
them, on a device Clerk has never seen. Nothing may stop them partway, or the build is
rejected as "unable to sign in". The app has no special demo code path: the demo
account is an ordinary account made through the app on staging.

**The trap:** Clerk's **Device Trust** (formerly Client Trust; the sign-in status is still
`needs_client_trust`) asks for an email code when a password sign-in comes from a new
device. `auth-screen.tsx` handles that with the code screen, but the reviewer can't open
the demo account's inbox.

**Set it up** (needs Clerk Dashboard and App Store Connect access):
1. **Create the account through the app**, on a staging build (Expo Go against staging or
   a TestFlight build), not a seed. Use a team-owned inbox you can read, since sign-up
   sends a verification code. Pick a username and a strong password, and keep the
   password in the team's password manager, never in the repo or an issue.
2. **Fill it in** so every screen the reviewer opens has something: a profile photo, a
   published trip with a few posts (with places), and a story.
3. **Let it skip Device Trust.** Prefer exempting just this user, with Clerk's per-user
   `bypass_client_trust` flag. With the development instance's secret key in
   `apps/api/.env`:
   `npm run device-trust:dev -w apps/api -- <demo email> on`
   (`show` prints the setting, `off` undoes it). The script reads the user back after
   setting it and fails if the flag didn't stick, since Clerk's API reference doesn't list
   it yet. If it fails, turn Device Trust off for the whole instance instead: Clerk
   Dashboard → **Protect** → **Sign-in security** → **Device Trust** row → settings → turn
   off **Enable** → **Save**. That drops the new-device email for every user, so note the
   change in the PR or issue that ships the build.
4. **Check it like a reviewer:** erase a simulator (Device → Erase All Content and
   Settings), install the build, sign in with the demo account. It must go straight to
   the feed with no code screen.
5. **Give it to Apple:** App Store Connect → the app → TestFlight → Test Information →
   Sign-in information: the demo email (or username) and password, with "Sign-in
   required" ticked. For a store submission, the same fields are under App Review
   Information on the version page.

**User cap:** a Clerk development instance holds 100 users by default (Clerk changelog,
2026-12-03); production instances have no cap. The showcase build stays on the
development instance, which fits a class demo and review. Moving to production is
#218 INF-3.

## One-time setup

**Expo** (done)
1. Create an Expo account or organization for the team.
2. In `apps/mobile`, run `npx eas-cli@latest init`, then
   `npx eas-cli@latest update:configure`, and commit the changes to `app.json`,
   `eas.json` and `package.json`.
3. Set the app's `EXPO_PUBLIC_*` variables for the `preview` environment on expo.dev
   (Project → Environment variables), or with `eas env:create` run from `apps/mobile`.
   Both are set: `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY`, and `EXPO_PUBLIC_API_URL` pointing
   at staging, the `ApiUrl` output of `YujiStagingApi` (an `execute-api` address since
   #216 INF-2), without `/api`, since the app adds that itself. If staging's address
   changes, update it there too, and cut a new TestFlight build: the URL is built in.
   
4. Set `EXPO_PUBLIC_API_URL` for the `preview` environment on expo.dev (Project →
   Environment variables) to the staging API, the `ApiUrl` output of `YujiStagingApi`
   (see [process/deployment.md](process/deployment.md)). Until it's set, previews can't
   reach an API and the feed shows its error state.

**GitHub** (repo Settings)
1. Add a secret `EXPO_TOKEN`: an access token from expo.dev → Account settings →
   Access tokens. (Done.)
2. Make the **Release label** check required: in Settings → Rules (or Branches), add a
   rule for `main` that requires the "Release label" status check, so a PR can't
   merge without one. This needs admin access. The labels themselves already exist.

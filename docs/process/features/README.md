# Feature map

How to reach each feature in the app, what to tap, what you should see, and
what tends to trip you up. Use it when you check a change in the
[iOS Simulator](../verification-simulator.md), and for the "How to reproduce"
steps of a [verification report](../verification.md#6-report).

| Feature | Covers |
|---|---|
| [Feed and posts](feed-and-posts.md) | Feed, saving a trip, a post, likes, comments |
| [Trips](trips.md) | Creating a trip, adding a post, the bucket, members and invites, publishing, notifications |
| [Saved](saved.md) | Planning trips, saved trips, saved places |
| [Maps and search](maps-and-search.md) | The map, search, places |
| [Profile and follows](profile-and-follows.md) | Your profile, follower lists, other people, following |

Not mapped yet: stories, settings, blocking and reporting, sharing, editing or
deleting things, and sign-in and onboarding (mocks skip them).

## Before you start

The paths were walked in Expo Go with mock data, started from `apps/mobile`:

```bash
EXPO_PUBLIC_API_MOCKS=all npx expo start --go --ios --port 8084
```

Check that the server is worth testing against:

1. `curl -s localhost:8084/status` prints `packager-status:running`.
2. `lsof -a -d cwd -p "$(lsof -t -iTCP:8084 -sTCP:LISTEN | head -1)"` shows
   your checkout, not another worktree.
3. **My Profile** says **Mock Traveler**. If it doesn't, mocks are off.

## Things that apply everywhere

- **Mock data lives in memory.** Restarting the app resets likes, saves,
  comments, follows and anything you created, so do a whole path in one run.
- **A freshly booted simulator is slow.** Opening the app can time out for a few
  minutes, and a system sheet can take most of a minute to appear. Retry
  `xcrun simctl openurl booted exp://127.0.0.1:8084` before assuming a bug.
- **Deep links** open a screen on top of where you are:
  `xcrun simctl openurl booted "exp://127.0.0.1:8084/--/notifications"`.
  "Back" then returns to the previous screen.
- **System permission prompts** (photos, location) block the app until someone
  answers. An agent asks a person before allowing one.
  `xcrun simctl privacy booted reset <photos|location> host.exp.Exponent`
  makes it ask again.
- **Names in quotes** below are accessibility labels, which are steadier to
  target than screen coordinates.

## Keeping it current

A PR that changes how you reach or use a mapped feature updates its file. Write
down only what you have seen in the running app, and list the rest under
"Not checked".

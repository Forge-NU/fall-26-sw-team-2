# Moderation: reports and blocks

People can report a post, comment, story or account, and block other users
(#176 SAFE-1). The terms promise that the team reviews reports and removes
objectionable content **within 24 hours**, and Apple checks for this (App Review
guideline 1.2). While external testers are on TestFlight, someone checks the open
reports at least once a day.

## What the app does on its own

- **Block** works both ways. Neither person sees the other's profile, trips, posts,
  stories, comments or notifications, and neither can follow, comment on or invite
  the other. Blocking drops follows in both directions and cancels pending trip
  invites between them. The blocked person isn't told. Unblock from Settings ›
  Blocked accounts; follows don't come back.
- **Block and shared trips:** the two can't both be on a trip, counting pending
  invites. Whoever blocks leaves the trips they share. An owner can't leave their
  own trip, so when the owner blocks, the other person is removed. If only one of
  the two has joined, the other's pending invite is cancelled. No one can be
  invited to, or accept an invite to, a trip that has someone on it across a block
  from them. Unblocking doesn't put anyone back.
- **Report** stores a row in `reports` with the target, a reason and the reporter.
  Reporting the same thing again while it's open doesn't add a row. Nothing is
  hidden automatically: a person reviews it.

## Reviewing reports

Run the moderation script in the API container. Open a shell in the running task
([deployment.md](deployment.md#day-to-day), ECS Exec), then:

```bash
node dist/src/safety/moderate.main.js reports
```

It lists open reports, oldest first: the report id, what was reported (`type` and
`target` id), the reason and the reporter. Look at the content (`target` is a post,
comment or story id, or a user id) and decide:

| Decision | Command |
|---|---|
| Remove a post (photos and comments go with it) | `node dist/src/safety/moderate.main.js remove-post <postId>` |
| Remove a comment (and its replies) | `node dist/src/safety/moderate.main.js remove-comment <commentId>` |
| Remove a story | `node dist/src/safety/moderate.main.js remove-story <storyId>` |
| Remove an account and everything in it, including the Clerk user | `node dist/src/safety/moderate.main.js remove-user <userId>` |
| Nothing wrong: close the report | `node dist/src/safety/moderate.main.js resolve <reportId>` |

Removing something also closes every open report about it. `remove-user` uses the
same code as Delete account in the app, so it can't be undone.

Locally, against your `.env` database: `npm run moderate:dev -w apps/api -- reports`.

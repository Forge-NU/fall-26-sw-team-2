# Verification report

Write this for the reviewer: what was checked, what was considered and left
unchecked, and how to check it themselves. It goes in the Verification section
of the PR description. CI fails the PR if a heading is missing or empty.

Save it as `.verification/<branch>.md` (replace `/` in the branch name with
`-`; git ignores the folder), with screenshots in `.verification/<branch>/`.
The first line records which code was checked. Get the value once the checks and
any edits they caused are finished:

```bash
bash scripts/run-checks.sh fingerprint
```

Use these headings in this order, and keep a heading with "None" and the reason
rather than dropping it.

```markdown
<!-- checked: <fingerprint> -->

### Local CI
- mobile: lint, typecheck, test:ui (148 passed) - pass
- export: pass
- e2e: not run, Docker wasn't running

### Tests added or changed
- `apps/mobile/scripts/rating.test.mjs`: half stars round the same way in the list and on the map sheet (failed before the fix)

### Edge cases
Covered
- Place with no ratings: the row is hidden (test)
- A very long place name wraps to two lines (simulator)

Not covered
- Rating changes while the sheet is open: it only refreshes on reopen

### Simulator / device
Expo Go with mocks, iPhone 17 simulator, light and dark. Not tried on a physical device.
[screenshots]

### How to reproduce
Setup: `cd apps/mobile && EXPO_PUBLIC_API_MOCKS=all npx expo start --go --ios`
1. Open Explore and tap a pin. The sheet shows a rating row under the name.
2. Tap a pin with no ratings. The sheet has no rating row.
```

- **Local CI**: each area from [the local CI checks](verification.md#3-run-the-ci-checks-locally) that your change touches, with pass, fail or not run and why.
- **Tests**: one line each on what behaviour it protects, not how it's written.
- **Edge cases**: only cases that weren't obvious to test; routine checks don't belong here, and "None" is a fine answer. Say how each covered one was checked (test, simulator or by hand). List the ones you thought of and didn't check; that's as useful as the covered list.
- **Simulator / device**: what you ran it on. Say plainly if you didn't, and don't claim a device you didn't use.
- **How to reproduce**: setup first (mocks or real API, migrations, env vars, dev build), then numbered steps with what the reviewer should see. Only write steps you've run. If nothing is visible in the app, give the command or request to run instead.

Put failures first and plainly, with the error, if anything is still failing. Don't round "mostly passing" up to "passing". If you changed files during verification (lint autofix, a fix for a failing test), say so.

## Putting it in the PR

The PR template has a Verification section between two marker comments. Paste
the report there, or let the script replace just that section:

```bash
node .github/scripts/set-pr-section.mjs <pr-number> verification .verification/<branch>.md
```

After pushing more commits, [update the report](verification.md#after-more-changes) and run it
again. Screenshots can't be uploaded from the command line: drag them into the
section on GitHub, and add them again after each replacement.

# Verification

How to show that a change works before calling it done: which check to use
when, how to run it, and how to report it. It applies to everyone working in
the repo, people and coding agents alike.

"Done" means you ran something that would have failed if the change were wrong,
and you can say what it was. A clear "I didn't check X" is more useful than a
confident "everything works" that turns out to be untrue.

## What to use when

| Your change | Do this |
|---|---|
| Any code change | Run the [CI checks](#3-run-the-ci-checks-locally) for the areas you touched |
| Logic (not pure layout) | Also make sure a [test](#2-make-sure-a-test-covers-the-behaviour) would fail without it |
| Bug fix | A test that fails before the fix and passes after |
| Anything visible in the app | Also [look at it in the iOS Simulator](#4-look-at-it-in-the-ios-simulator-any-ui-visible-change) |
| API queries, constraints, migrations | Also the e2e suite (needs Docker) |
| Dependencies (`package-lock.json`) | `npm install` at the root, then every area |
| Docs only | No CI area applies; check links and commands you wrote |
| Any PR | Finish with the [report](#6-report) |
| Branch already has a PR | Also [read its CI](#5-ci-on-github-only-when-a-pr-already-exists) |

Work through these steps in order. Skip one only when it truly doesn't apply,
and say so in the report.

## 1. Know what changed

```bash
git diff --stat $(git merge-base HEAD origin/main)   # committed on this branch
git status --short                                    # uncommitted and untracked
```

From that, decide which areas are touched (api, mobile, shared-types, infra, `.github/scripts`) and whether anything is visible on screen. A change to `apps/shared-types` touches both api and mobile.

## 2. Make sure a test covers the behaviour

Before running suites, ask: is there a test that would fail without this change? If not, and the change is logic rather than pure layout, add one. Tests that pass whether or not your code is right prove nothing.

- **Mobile logic**: `apps/mobile/scripts/<feature>.test.mjs`, Node's built-in test runner, imports app code through the `@/` alias loader. Keep logic in plain functions (in `src/lib` or next to the component) so it's testable without rendering. Look at a neighbouring test like `google-map.test.mjs` for the pattern.
- **API unit**: `*.spec.ts` next to the code in `apps/api/src`, jest.
- **API against Postgres** (queries, constraints, migrations): `apps/api/test/*.e2e-spec.ts`. Some suites only run when `FOLLOW_TEST_DATABASE_URL` / `SEARCH_TEST_DATABASE_URL` are set; `run-checks.sh` (below) sets them.
- **Infra**: `infra/test/*.test.ts`.

While iterating, run just the file you're working on:

```bash
cd apps/mobile && node --experimental-strip-types --import ./scripts/alias-loader.mjs --test scripts/<feature>.test.mjs
cd apps/api && npx jest src/<path>.spec.ts
# one e2e suite: go through the npm script, which adds the Node flag Prisma needs
# (after run-checks.sh e2e has created and migrated yuji_e2e once)
cd apps/api && DATABASE_URL="postgresql://yuji:yuji@localhost:5433/yuji_e2e?schema=public" npm run test:e2e -- test/<suite>
```

For a bug fix, the best evidence is a test that failed before the fix and passes after. If you can, run it once before fixing to see it fail.

### Edge cases

Passing tests only show that what you thought of works. Before writing tests,
list what could go wrong with this change, and keep the list for the report.
Common places to look:

- **Input**: empty, missing, very long, unusual characters, out of range.
- **Count**: zero, one, many, past a page boundary.
- **Who's asking**: signed out, not the owner, blocked or private account.
- **Timing**: double tap, repeated request, two people changing the same thing, data deleted in between.
- **Failure**: offline, slow or failed request, a third-party service down.
- **Existing data**: rows created before this change, older app versions calling the API.

## 3. Run the CI checks locally

`run-checks.sh` (in [`scripts/`](../../scripts/run-checks.sh)) runs the same steps as the PR workflows for the areas your diff touches, and prints a pass/fail summary with the tail of any failing log:

```bash
bash scripts/run-checks.sh            # areas picked from the diff
bash scripts/run-checks.sh mobile     # one area while fixing
bash scripts/run-checks.sh all        # everything
```

| Area | CI job it mirrors | What runs |
|---|---|---|
| `api` | lint-and-test-api, build-api | shared-types build, `prisma generate`, lint, typecheck, jest, `nest build` |
| `e2e` | e2e-api | e2e suite against a throwaway `yuji_e2e` database in the local docker-compose Postgres (port 5433) |
| `mobile` | lint-and-test-mobile | `expo lint`, `tsc --noEmit`, `test:ui` |
| `export` | build-mobile | `expo export --platform all` (a few minutes) |
| `infra` | build-infra | typecheck, tests, `cdk synth` (no AWS credentials needed) |
| `comments` | Coding Standards workflow | rejects added comments and file names that aren't kebab-case |
| `release` | Release Version and Verification Report workflows | tests for the scripts in `.github/scripts` |

The full run can take several minutes. Run targeted areas while fixing, then one final full run of the detected areas on the finished code; a pass from before your last edit doesn't count.

Things that trip this up:

- **API lint runs `--fix`** (that's what CI runs) and can rewrite files. The script notes it when that happens: look at the diff, since those edits are now part of your change.
- **e2e needs Docker.** If Docker isn't running the script skips e2e and says so; report it as not run, don't treat it as passed. The script never touches your dev `yuji` database.
- **Dependencies changed** (`package-lock.json`, a new package): run `npm install` at the repo root first, and for mobile packages add them with `npx expo install`, not `npm install`.
- **Lint suppressions**: don't add entries to `apps/mobile/eslint-suppressions.json` or `eslint-disable` comments to get green. Fix the code. If you removed a suppressed problem, `npm run lint:prune` cleans up the stale entry.
- **A test fails that seems unrelated**: check whether it fails on `main` too (`git stash` or a quick worktree) before deciding it isn't yours. Rerun a suspected flake once; if it passes the second time, mention it in the report rather than hiding it.
- **Never make a check pass by weakening it**: no skipping tests, loosening assertions, `any` casts to silence tsc, or editing CI. If a check is wrong, say so and ask.

### After more changes

A report covers the code as it was when the checks ran. When the code changes
afterwards, re-run only what the change can affect:

```bash
bash scripts/run-checks.sh since <fingerprint from the report>
```

| Changed since the report | Re-run |
|---|---|
| Nothing, or docs only | Nothing |
| Only test files | Those files, plus lint and typecheck for their package |
| Mobile logic | Mobile lint, typecheck, tests and export |
| Mobile screens or styles | The above, plus the affected screens in the simulator |
| API code | API lint, tests, build and e2e |
| Infra | Infra checks |
| `shared-types`, `package.json`, `package-lock.json`, `.nvmrc` | Every area that depends on it |

Prefix either form with `DRY_RUN=1` to see what would run without running it.

The script picks the areas; whether a screen needs another look in the simulator
is your call. A merge from `main` counts as a change. If you're unsure what a
change affects (a test helper, a config file), run the whole area. Keep the
earlier results in the report and update only the lines you re-ran, so it still
covers the whole PR.

## 4. Look at it in the iOS Simulator (any UI-visible change)

If the change affects what a screen shows or how it behaves (layout, styles, copy, navigation, gestures, motion, haptics, loading/empty/error states), look at it running. Tests and tsc can't tell you the button is under the tab bar or the sheet doesn't open. Logic-only changes with no visible effect can skip this; say so in the report.

See [Checking a change in the iOS Simulator](verification-simulator.md) for how: Expo Go with API mocks is the default; a development build is needed when native code or config changed, or to see Google's map. iOS only; leave Android out.

What to actually check, not just "it launched":

- Navigate to the changed screen and take a screenshot of the new state.
- Do the interaction the change is about (tap, swipe, type, submit) and screenshot the result.
- Hit the states the change touches: empty, loading, error, long text, a second item.
- If colours or materials changed, check dark mode too. If motion changed, check that Reduce Motion still behaves.
- Read the Metro logs for red-box errors and new warnings.

Compare what you see against what the issue asked for, not against your own memory of the code.

For screen changes, also go through the [UI checklist](ui-checklist.md).

## 5. CI on GitHub (only when a PR already exists)

Run the checks locally first rather than pushing to see what CI says. Once the branch has a PR, read its checks:

```bash
gh pr checks                       # status of each check
gh run view <run-id> --log-failed  # the failing step's log
```

A failure there that passes locally usually means a difference in environment: Node version (`.nvmrc`), a clean `npm ci` install, a file you forgot to commit (`git status`), or Linux vs macOS path case. The **Release label** check fails until the PR has exactly one of `release:patch`, `release:minor`, `release:major`; that's a label, not a code problem. The **Verification report** check fails until the PR description has a [report](#6-report) with every heading filled in. The **App Preview** job builds an Expo Go preview that talks to staging, so screens calling endpoints that aren't on `main` yet will 404 there; that's expected and covered by mocks plus e2e locally.

## 6. Report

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

- **Local CI**: each area from step 3 that your change touches, with pass, fail or not run and why.
- **Tests**: one line each on what behaviour it protects, not how it's written.
- **Edge cases**: only cases that weren't obvious to test; routine checks don't belong here, and "None" is a fine answer. Say how each covered one was checked (test, simulator or by hand). List the ones you thought of and didn't check; that's as useful as the covered list.
- **Simulator / device**: what you ran it on. Say plainly if you didn't, and don't claim a device you didn't use.
- **How to reproduce**: setup first (mocks or real API, migrations, env vars, dev build), then numbered steps with what the reviewer should see. Only write steps you've run. If nothing is visible in the app, give the command or request to run instead.

Put failures first and plainly, with the error, if anything is still failing. Don't round "mostly passing" up to "passing". If you changed files during verification (lint autofix, a fix for a failing test), say so.

### Putting it in the PR

The PR template has a Verification section between two marker comments. Paste
the report there, or let the script replace just that section:

```bash
node .github/scripts/set-pr-section.mjs <pr-number> verification .verification/<branch>.md
```

After pushing more commits, [update the report](#after-more-changes) and run it
again. Screenshots can't be uploaded from the command line: drag them into the
section on GitHub, and add them again after each replacement.

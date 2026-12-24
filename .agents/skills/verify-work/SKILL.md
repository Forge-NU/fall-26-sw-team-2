---
name: verify-work
description: How to prove a change in the Yuji repo works before calling it done - run the same lint, typecheck, unit, e2e, build and cdk checks CI runs, look at UI changes in the iOS Simulator, read CI on an open PR, and report exactly what was and wasn't verified. Use this whenever you finish or are about to finish any code change in this repo (api, mobile, shared-types, infra, workflows), before committing, before handing work to the user for testing, before saying "done", "fixed", "works" or "ready", when asked to check, verify, test, or "make sure CI passes", and when a PR's checks fail. Use it even for small changes; a one-line fix still gets the checks for its area.
---

# Verify work in Yuji

**Read [`docs/process/verification.md`](../../../docs/process/verification.md) and follow it.** It holds the methods, when to use each, and the report format. Change the process there, not here. This file only adds what's specific to working as an agent.

The point is evidence: never say "done", "fixed" or "works" without having run something that would have failed if the change were wrong. Run the checks even for a one-line fix.

## Running the checks

```bash
bash .agents/skills/verify-work/scripts/run-checks.sh            # areas picked from the diff
bash .agents/skills/verify-work/scripts/run-checks.sh mobile     # one area while fixing
bash .agents/skills/verify-work/scripts/run-checks.sh all        # everything
```

If your agent can run commands in the background, start a full run that way and keep working.

## Driving the iOS Simulator

Follow [`docs/process/verification-simulator.md`](../../../docs/process/verification-simulator.md). Its terminal commands work from any agent. In Claude Code, use these tools in place of them:

- `mcp__Claude_Code_iOS_Simulator__control`: call `attach` first, before any build, so the person can watch. Screenshot before the first tap and after each tap or swipe, start swipes more than 4 points from the screen edge, and use `set_appearance` for dark mode. `mcp__Claude_Code_iOS_Simulator__build` can do the development build.
- `preview_start` with a configuration from `.claude/launch.json`, in place of running Metro or the API in a shell: `mobile-expo-go-mocks-ios-8084` (default; `mobile-expo-go-mocks-8084` clears the cache), `api-dev-3000` with `mobile-expo-go-local-api-8083` (local API), `mobile-dev-client-mocks-8081` or `mobile-dev-client-8081` (development build). Check `preview_list` before starting a second server, read errors with `preview_logs`, and `preview_stop` when done unless the person will keep using the app.

## Handing off

Write the report from section 6 of the doc, with all its headings, including the edge cases you didn't cover. Save it to `.verification/<branch>.md` as that section describes, and show it in your reply; the `open-pr` skill reads it from there. If a report already exists, use `run-checks.sh since <fingerprint>` and update it instead of starting over. Then commit or push only as the person you're working for has asked; don't push just to make CI run.

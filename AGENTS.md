# Yuji

A travel app for finding where to go and what to do from other people's rated itineraries. Instructions for coding agents; people should start with the [README](README.md).

## Layout

| Path | What it is |
|---|---|
| `apps/mobile` | Expo (React Native) app. Read [apps/mobile/AGENTS.md](apps/mobile/AGENTS.md) before changing it. |
| `apps/api` | NestJS API with Prisma and Postgres |
| `apps/shared-types` | Types both use. A change here affects api and mobile. |
| `infra` | AWS CDK stacks for staging |
| `docs/architecture` | How each feature works. Read the relevant one first, and update it when you change behavior. |
| `docs/product` | Product decisions |
| `docs/process` | Setup, verification, UI checklist, deployment |

## Setup

Node 24 (`.nvmrc`). Install from the repo root: `npm install`, then `npm run build -w shared-types`. The [README](README.md#getting-started) covers env files and the local database.

## Working on an issue

Work however suits you. The one requirement: every PR carries a **verification report** in the format of [verification.md](docs/process/verification.md), showing what was checked, what wasn't, and how a reviewer can reproduce it. The `verify-work` skill writes it.

Two optional helpers, for when they're useful:

- `kickoff` (run it by name, e.g. `/kickoff 266`): choose the base branch, create the branch and list open questions before planning.
- `open-pr`: fill in the PR template and attach the report; the author approves the summary.

Skills live in `.agents/skills/`. If your agent doesn't load them by itself, open the matching `SKILL.md` and follow it.

## Rules

- Never say "done" or "fixed" without having run something that would have failed if the change were wrong.
- Never commit secrets, API keys or `.env` files, and never print their values.
- Work on a branch, never directly on `main`. Push only when asked.
- Don't make a check pass by weakening it: no skipped tests, loosened assertions or new lint suppressions.
- Every PR closes an issue, needs one approval and exactly one release label (see [release-process.md](docs/release-process.md)).
- Add mobile dependencies with `npx expo install`. Never edit `apps/mobile/ios/` by hand.
- UI changes follow the [UI checklist](docs/process/ui-checklist.md). We build for iOS only for now.

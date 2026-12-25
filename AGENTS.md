# Yuji

A travel app for finding where to go and what to do from other people's rated itineraries. Instructions for coding agents; people should start with the [README](README.md).

## Layout

| Path | What it is |
|---|---|
| `apps/mobile` | Expo (React Native) app. Read [apps/mobile/AGENTS.md](apps/mobile/AGENTS.md) before changing it. |
| `apps/api` | NestJS API with Prisma and Postgres |
| `apps/shared-types` | Types both use. A change here affects api and mobile. |
| `infra` | AWS CDK stacks for staging |
| `docs/architecture` | Why each feature works the way it does, and its rules. Pick the doc from the [index](docs/architecture/README.md), read it first, and update it when you change behavior. |
| `docs/product` | Product decisions |
| `docs/process` | Setup, verification, UI checklist, deployment |
| `docs/process/features` | How to reach and check each feature in the running app |

## Setup

Node 24 (`.nvmrc`). Install from the repo root: `npm install`, then `npm run build -w shared-types`. The [README](README.md#getting-started) covers env files and the local database.

## Working on an issue

Work however suits you: no particular agent, skill or workflow is required. What every PR needs:

- Passing checks. Run them locally with `bash scripts/run-checks.sh`.
- A **verification report** in the format of [verification-report.md](docs/process/verification-report.md), showing what was checked, what wasn't, and how someone else can reproduce it.

## Rules

- No new code comments. CI enforces this and the other [coding standards](docs/process/coding-standards.md); read them only if a check fails.
- Never say "done" or "fixed" without having run something that would have failed if the change were wrong.
- Never commit secrets, API keys or `.env` files, and never print their values.
- Work on a branch, never directly on `main`. Push only when asked.
- Don't make a check pass by weakening it: no skipped tests, loosened assertions or new lint suppressions.
- Every PR closes an issue, passes CI before merging, and has exactly one release label (see [release-process.md](docs/release-process.md)).
- Add mobile dependencies with `npx expo install`. Never edit `apps/mobile/ios/` by hand.
- UI changes follow the [UI checklist](docs/process/ui-checklist.md). We build for iOS only for now.

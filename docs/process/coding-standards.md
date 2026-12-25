# Coding standards

For people and coding agents alike. Each rule says what enforces it.

## No code comments

Don't add comments to code. They go stale, mislead, and get used to excuse a
shortcut that better design would remove.

When you feel one is needed:

- Rename the variable, function or type until the code says it.
- Split the function so the hard part has a name.
- Write a test whose name states the behavior or the outside constraint.
- Put how a feature works in `docs/architecture/`.
- Explain a change in the commit message or PR description.

This includes tool directives such as `eslint-disable` and `@ts-expect-error`:
fix the code instead. Only shebangs and `/// <reference` lines are allowed.

Existing comments can stay until you edit them. Changing a line that has one
means removing it.

**Enforced by:** the `No new comments` check, on added and changed lines in
TypeScript, JavaScript, Prisma and shell files. In shell files it only sees
comments that start a line. Run it with `bash scripts/run-checks.sh comments`.

## Don't weaken a check

No skipped tests, loosened assertions or new lint suppressions to get to green.

**Enforced by:** the comment check catches `eslint-disable` and `@ts-` comments.
The rest is a judgment call.

## File names

kebab-case, with dotted suffixes such as `posts.service.spec.ts`. Expo Router's
`_layout`, `+not-found` and `[id]` names are allowed.

**Enforced by:** the `File names` check.

## Imports

In mobile, import with `@/`, not `../`. The apps share code only through
`shared-types`.

**Enforced by:** `no-restricted-imports` in each app's ESLint config.

## Types

No explicit `any`. The API compiles in strict mode, except property
initialization.

**Enforced by:** `no-explicit-any` in ESLint, and the typecheck step for each
app.

## Theme tokens

Colors and sizes come from `src/constants`, not from values typed into a screen.
See the [UI checklist](ui-checklist.md).

**Enforced by:** mobile ESLint.

## Dependencies and generated files

Add mobile dependencies with `npx expo install`. Never edit `apps/mobile/ios/`
by hand.

**Enforced by:** nothing yet.

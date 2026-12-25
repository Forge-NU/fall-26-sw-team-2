# UI-1: Theme and primitive components

Shared theme and primitives for mobile screens. The checklist for UI changes is [docs/process/ui-checklist.md](../process/ui-checklist.md). Current designs are in [Yuji v2](https://www.figma.com/design/lhTYsgTRqh6Rhh2kBBCdvZ).

## Theme

Import `Theme`, `Palette`, `Typography`, `Spacing` and `Radii` from `@/constants/theme`, and use them instead of hard-coded colors or sizes. Component-specific sizes go in `src/constants/*-tokens.ts`. The font is the iOS system font (SF Pro), so no family is set.

Use color roles (`Theme.colors`), which `apps/mobile/src/constants/theme.ts` defines:

- White text on coral 500 (`primary`) is always bold.
- Coral text that isn't bold uses `textAccent`, never `primary`.
- Gray text that matters is never lighter than `textSecondary`; `textDisabled` is for disabled things only.
- `brandLogo` never sits behind text.

There's no dark design: both color mode keys use the light theme.

The lint rule in `apps/mobile/eslint.config.js` flags literal colors and sizes outside `src/constants/`. Older hits are counted per file in `eslint-suppressions.json`, so only new ones fail. After fixing some, run `npm run lint:prune`.

Dates are `YYYY-MM-DD` strings in the user's local time. Use the helpers in `@/utils/local-date`.

## Screens

Every screen starts with `Screen` from `@/components/ui/screen`, which handles the safe area, background, gutters and max width, and the loading, error and empty states (in that order of precedence). Pass `error={query.data ? null : query.error}`, so a failed refresh doesn't hide what already loaded. Props are documented in `screen.tsx`.

## Components

Primitives are in `apps/mobile/src/components/ui/`; check there before building one. Props are documented on their types.

- Text is `AppText`; buttons are `Button` (primary, secondary, tertiary or tinted) or `IconButton`; fields are `Input` or `DateField`.
- `Button`'s `loading` also blocks repeat presses.
- `Skeleton` follows Reduce Motion.
- To ask before an action, use `confirmAction` from `@/lib/confirm` (the system alert, which doesn't appear on web). Wording rules are in the [UI checklist](../process/ui-checklist.md).
- Toasts: `useToast()` in components, `showToast` from `@/lib/toast` elsewhere. A new message replaces the old one, `duration: 0` keeps one until dismissed, and `showToast` returns `false` without queuing if no provider is mounted.

## Preview and verification

The development-only route `/components-preview` shows the primitives, including `Screen`'s states. Run `npm run typecheck`, `npm run lint` and `npm run test:ui`.

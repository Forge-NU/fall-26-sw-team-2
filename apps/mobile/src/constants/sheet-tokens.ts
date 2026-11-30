import { Palette } from './palette';
import { Radii, Spacing } from './theme';

// One look for BottomSheet and the map's panel: corners, handle, background
// and padding. The backdrop is Theme.colors.scrim.
export const SheetTokens = {
  radius: Radii.lg,
  background: Palette.white,
  paddingHorizontal: Spacing.three,
  paddingTop: Spacing.two,
  handle: { width: 36, height: 5, color: Palette.neutral300 },
  // BottomSheet grouped: a bg/subtle sheet with white inset groups (MAP-06a)
  grouped: {
    background: Palette.neutral100, // bg/subtle
    closeButton: 32,
    closeGlyph: 18,
    closeTarget: 44,
  },
} as const;

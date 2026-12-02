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
  // The comments form sheet's heights, as fractions of full: half, then full (POST-03a)
  commentsDetents: [0.5, 1],
  // BottomSheet grouped: a bg/subtle sheet with white inset groups (MAP-06a)
  grouped: {
    background: Palette.neutral100, // bg/subtle
    closeButton: 32,
    closeGlyph: 18,
    closeTarget: 44,
  },
} as const;

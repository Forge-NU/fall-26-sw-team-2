import { Palette } from './palette';
import { Radii, Spacing } from './theme';

// One look for BottomSheet and the map's panel: corners, handle, background
// and padding. The backdrop is Theme.colors.scrim.
export const SheetTokens = {
  radius: Radii.lg,
  background: Palette.white,
  paddingHorizontal: Spacing.three,
  paddingTop: Spacing.two,
  // On iOS the system sheet draws its own grabber in the top 20 points
  nativePaddingTop: Spacing.four,
  handle: { width: 36, height: 5, color: Palette.neutral300 },
  // The round close button in the title row (Bottom sheet shell)
  close: { button: 32, glyph: 18, target: 44, background: Palette.neutral100 }, // bg/subtle
  // The comments form sheet's heights, as fractions of full: half, then full (POST-03a)
  commentsDetents: [0.5, 1],
  // BottomSheet grouped: a bg/subtle sheet with white inset groups (MAP-06a)
  grouped: {
    background: Palette.neutral100, // bg/subtle
  },
} as const;

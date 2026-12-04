import { Palette } from './palette';
import { Radii, Spacing } from './theme';

// Figma: Comment composer (POST-03a, 03c). The field is a filled pill, not the
// outlined Text field.
export const CommentTokens = {
  fieldBackground: Palette.neutral100, // bg/subtle
  fieldRadius: Radii.lg,
  fieldMinHeight: Spacing.five + Spacing.two, // 40
  fieldPaddingHorizontal: Spacing.three,
  fieldPaddingVertical: Spacing.two,
} as const;

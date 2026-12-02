import { Palette } from './palette';
import { Typography } from './typography';

export const EmptyStateTokens = {
  maxWidth: 361,
  padding: 16,
  paddingVertical: 12,
  gap: 8,
  copyGap: 4,
  copyMaxWidth: 260,
  actionMarginTop: 4,
  titleTypography: Typography.headline,
  iconSize: 20,
  iconColor: Palette.neutral500,
  // Figma: Empty state. The icon on a bg/accent-subtle circle, a Title, an
  // optional Subhead body in text/secondary and a primary button. AUTH-08
  // "Couldn't load your profile", SAVED-04 "No saved trips yet".
  badge: {
    // 280 wide, so the Subhead body wraps like SAVED-04
    maxWidth: 280,
    paddingHorizontal: 24,
    paddingVertical: 32,
    gap: 16,
    size: 64,
    borderRadius: 999, // radius/full
    background: Palette.coral100, // bg/accent-subtle
    iconSize: 28,
    iconColor: Palette.coral500, // icon/active
    titleTypography: Typography.title,
    // Title to body
    copyGap: 8,
  },
} as const;

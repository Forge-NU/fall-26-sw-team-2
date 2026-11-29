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
  // Figma: Empty state. The icon on a bg/accent-subtle circle, a Title and a
  // primary button. AUTH-08 "Couldn't load your profile".
  badge: {
    paddingHorizontal: 24,
    paddingVertical: 32,
    gap: 16,
    size: 64,
    borderRadius: 999, // radius/full
    background: Palette.coral100, // bg/accent-subtle
    iconSize: 28,
    iconColor: Palette.coral500, // icon/active
    titleTypography: Typography.title,
  },
} as const;

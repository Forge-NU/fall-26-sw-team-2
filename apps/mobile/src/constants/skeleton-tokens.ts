import { Palette } from './palette';

// Loading placeholders.
export const SkeletonTokens = {
  background: Palette.neutral100,
  height: 16,
  radius: 4,
  duration: 900,
  minOpacity: 0.45,
  maxOpacity: 1,
  previewSize: 44,
  previewGap: 8,
  // The Card skeleton (frame Skeleton, Type = Card): an image block, then two lines
  card: {
    imageHeight: 180,
    lineWide: 208,
    lineWideHeight: 14,
    lineNarrow: 136,
    lineNarrowHeight: 12,
  },
} as const;

import { Palette } from '@/constants/palette';

// The post card (Figma "Post card", SAVED-02 and the search Posts scope)
export const PostCardTokens = {
  // The pin before the place name
  pinIcon: 14,
  // Page dots under the photos (Figma "Media carousel dots"): the current one
  // is a coral pill, the rest grey dots, and a smaller last dot means more
  dots: {
    max: 5,
    size: 6,
    moreSize: 4,
    activeWidth: 16,
    gap: 6,
    active: Palette.coral500,
    inactive: Palette.neutral500,
  },
} as const;

import { Palette } from './palette';

// Add post (CREATE-07 to CREATE-10): the field boxes, the photo grid and the
// Choose trip rows.
export const PostTokens = {
  // Trip and location field boxes
  field: {
    minHeight: 52,
    radius: 14, // radius/md
    border: Palette.neutral300, // border/default
    paddingHorizontal: 12,
    paddingVertical: 10,
  },

  // Photo grid: four squares a row
  grid: {
    columns: 4,
    gap: 8,
    radius: 10, // radius/sm
    badgeSize: 22,
    badgeInset: 6,
    removeBackground: Palette.white,
    removeIcon: Palette.black,
    uploaded: Palette.green600, // feedback/success
    failed: Palette.red600, // feedback/error
    onBadge: Palette.white,
    // Uploading: the photo fades while the spinner runs
    pendingScrim: 'rgba(255, 255, 255, 0.55)',
    coverBackground: Palette.white,
    coverText: Palette.black,
    addBackground: Palette.coral100, // bg/accent-subtle
    addBorder: Palette.coral400,
    addText: Palette.coral600, // text/accent
  },

  // Choose trip rows
  trip: {
    thumb: 44,
    thumbRadius: 10, // radius/sm
    radio: 22,
    radioBorder: Palette.neutral300,
    radioSelected: Palette.coral500, // action/primary
    radioDot: 10,
    draftBackground: Palette.coral100, // bg/accent-subtle
    draftText: Palette.coral600, // text/accent
  },

  // The failed-draft banner (CREATE-09b)
  banner: {
    background: Palette.red50, // feedback/error-bg
    text: Palette.red800, // feedback/error-text
    icon: Palette.red600, // feedback/error
    radius: 14,
  },
} as const;

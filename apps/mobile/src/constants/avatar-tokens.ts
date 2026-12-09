import { Palette } from './palette';

export const AvatarTokens = {
  background: Palette.coral100, // bg/accent-subtle
  iconColor: Palette.coral700, // text/accent-strong

  sizes: {
    compact: {
      diameter: 20,
    },
    // Who added a bucket place (SHARE-08 Adder)
    adder: {
      diameter: 24,
    },
    // The map's person chip (MAP-4 #95)
    chip: {
      diameter: 28,
    },
    small: {
      diameter: 32,
    },
    // Rows in a list, like the map's "People who logged this"
    row: {
      diameter: 40,
    },
    medium: {
      diameter: 48,
    },
    large: {
      diameter: 80,
    },
    // Edit profile's photo picker (PROF-06)
    picker: {
      diameter: 96,
    },
  },
} as const;

export type AvatarSize = keyof typeof AvatarTokens.sizes;

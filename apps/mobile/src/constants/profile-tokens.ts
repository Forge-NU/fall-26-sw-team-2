import { Palette } from './palette';

// The profile, follow lists and Edit profile (frames PROF-01a to PROF-08c)
export const ProfileTokens = {
  // A trip on the Trips tab: a square photo, the title and "place · dates · places"
  tripRow: {
    cover: 56,
    coverRadius: 10, // radius/sm
    paddingVertical: 12,
  },
  // The badge on a post tile with more than one photo
  multiPhoto: {
    size: 18,
    inset: 8,
    color: 'white',
  },
  // Edit profile's name card
  editCard: {
    background: Palette.neutral50, // bg/card
    radius: 20, // radius/lg
  },
} as const;

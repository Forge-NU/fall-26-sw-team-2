import { Palette } from './palette';

// The trip card (#27 FEED-2, frame "Trip card / Full" in the v2 wireframes)
export const TripCardTokens = {
  heroHeight: 252,
  // The compact card's photo (frame "Trip card", used by Saved)
  compactImageHeight: 160,
  // The photo's fade, so the title stays readable: clear at the top, the
  // design's two bg/scrim layers stacked at the bottom
  heroScrim: {
    colors: ['rgba(11,11,12,0)', 'rgba(11,11,12,0.58)'],
    locations: [0.35, 1],
  },
  heroText: Palette.white,

  // A trip you own or joined, in Saved's Planning list (SHARE-10)
  planningRow: {
    paddingVertical: 12,
    gap: 12,
    thumbSize: 64, // Planning row Cover (58:43)
    thumbRadius: 14, // radius/md
    textGap: 4,
    chevronSize: 20,
    iconSize: 24,
  },

  // The wheel of posts: the middle post biggest, its neighbours smaller,
  // tilted and dimmed, on a gentle arc. Index 0 is the middle, 1 the next
  // ones out, 2 the outer ones; the wheel interpolates between them.
  wheel: {
    height: 168,
    postWidth: 124,
    postHeight: 156,
    // How far apart neighbouring posts sit, which is also one snap
    spacing: 100,
    // Extra pull towards the middle at 2 steps out, so the outer posts peek
    // in at the card's edges (172 from the middle rather than 200)
    outerPull: 28,
    scale: [1, 0.87, 0.74],
    rotateDeg: [0, 5, 10],
    dropY: [0, 5, 20],
    opacity: [1, 0.8, 0.6],
  },
} as const;

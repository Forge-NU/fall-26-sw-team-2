import { Palette } from './palette';
import { Typography } from './typography';

export const StoryTokens = {
  // Darkens the top and bottom of the photo so the controls and text stay readable
  mediaScrim: {
    colors: ['rgba(23,26,33,0.13)', 'rgba(23,26,33,0)', 'rgba(23,26,33,0.56)'],
    locations: [0, 0.5, 1],
  },
  overlayText: {
    fontWeight: Typography.title.fontWeight,
    fontSize: 22,
    lineHeight: 28,
    placeholder: 'rgba(255,252,250,0.7)',
  },
  // Post story (CREATE-02/03): the photo card, the white text label on it,
  // and the bordered Trip and Story date fields
  composer: {
    mediaHeight: 216,
    mediaRadius: 20, // radius/lg
    mediaBackground: Palette.neutral100, // bg/subtle, before a photo is picked
    textLabelBackground: Palette.white,
    textLabelRadius: 14, // radius/md
    fieldMinHeight: 48,
    fieldRadius: 14, // radius/md
    fieldBorder: Palette.neutral300, // border/default
  },
  // Choose a trip (CREATE-04): trip thumbnails, the radio and the New trip square
  chooser: {
    thumbSize: 48,
    thumbRadius: 10, // radius/sm
    radioSize: 22,
    radioBorderWidth: 1.5,
    radioDot: 12,
    radioBorder: Palette.neutral400,
    radioOn: Palette.coral500,
    symbolSize: 36,
    symbolRadius: 10, // radius/sm
    symbolBackground: Palette.coral100, // bg/accent-subtle
  },
  // The full-screen viewer (#25 STORY-3): dark bands behind the header and
  // caption, and the chips and progress bars over the photo
  viewer: {
    headerScrim: 'rgba(0,0,0,0.25)',
    captionScrim: 'rgba(0,0,0,0.35)',
    progressTrack: 'rgba(255,255,255,0.35)',
    chip: 'rgba(0,0,0,0.45)',
    textShadow: 'rgba(0,0,0,0.5)',
  },
} as const;

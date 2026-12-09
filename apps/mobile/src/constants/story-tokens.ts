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
  // A bubble in the stories bar (#27 FEED-2, "Story bubble" in the v2
  // wireframes): a ring around the avatar, the name under it
  bubble: {
    width: 76,
    ring: 72,
    avatar: 64,
    // Unseen, posting and failed rings; a seen ring is thinner
    ringWidth: 2.5,
    seenRingWidth: 1.5,
    // The + on your story and the ! on a failed one, at the avatar's bottom right
    badge: 24,
    badgeIcon: 16,
    badgeBorder: 2,
    badgeOffset: 48,
  },
  // The full-screen viewer (#25 STORY-3): fades behind the header and
  // caption, and the chips and progress bars over the photo
  viewer: {
    // The fades behind the header and caption (frame FEED-05), dark at the
    // screen's edge and clear towards the middle
    topScrim: { colors: ['rgba(0,0,0,0.35)', 'rgba(0,0,0,0)'], height: 180 },
    bottomScrim: { colors: ['rgba(0,0,0,0)', 'rgba(0,0,0,0.6)'], height: 320 },
    progressTrack: 'rgba(255,255,255,0.35)',
    chip: 'rgba(0,0,0,0.45)',
    tripChip: 'rgba(255,255,255,0.94)', // bg/overlay
    textShadow: 'rgba(0,0,0,0.5)',
  },
} as const;

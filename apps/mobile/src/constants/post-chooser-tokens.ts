import { Palette } from './palette';

// The Post chooser (CREATE-01): two gray option cards with a colored square
export const PostChooserTokens = {
  optionMinHeight: 72,
  optionRadius: 20, // radius/lg
  optionBackground: Palette.neutral50, // bg/card
  symbolSize: 44,
  symbolRadius: 14, // radius/md
  iconSize: 22,
  trip: { background: Palette.coral500, icon: 'white' }, // action/primary
  story: { background: Palette.coral100, icon: 'coral500' }, // bg/accent-subtle
} as const;

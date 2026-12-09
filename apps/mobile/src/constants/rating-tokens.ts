import { ContentTokens } from './content-tokens';

// StarRating (RATE-2 #92). Sizes are star glyph sizes in points.
export const RatingTokens = {
  sizes: {
    // Star rating Mode=Display is 14 everywhere (rows, cards, the post detail
    // place line); Mode=Input is 32 (POST-05a)
    small: 14, // trip page rows, cards, search results
    medium: 14, // post detail (#43 POST-3)
    large: 32, // the rating input
  },
  /** Space between stars in a display */
  gap: 2,
  /** Space between the stars and the "4.3 · 12" label */
  labelGap: 4,
  // Palette keys, not values: Icon and AppText take a key
  filledColor: 'coral500',
  emptyColor: 'coral500',
  labelColor: 'neutral500',
  /** Each star in the input is at least this big to tap */
  inputTarget: ContentTokens.actionSize,
  pressedOpacity: 0.7,
  disabledOpacity: ContentTokens.disabledOpacity,
} as const;

export type RatingSize = keyof typeof RatingTokens.sizes;

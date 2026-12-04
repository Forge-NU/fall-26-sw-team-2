import { ButtonTokens } from "./button-tokens";

// Responsive adaptations; final card dimensions are pending design review.
export const ContentTokens = {
  maxCardWidth: 560,
  maxPhotoHeight: 360,
  photoAspectRatio: 4 / 3,
  actionSize: ButtonTokens.minHeight,
  disabledOpacity: ButtonTokens.disabledOpacity,
  // Text links and counts while pressed, like RatingTokens.pressedOpacity
  pressedOpacity: 0.7,
} as const;

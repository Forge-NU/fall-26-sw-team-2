import { Palette } from './palette';
import { Typography } from './typography';

export const InputTokens = {
  // Figma: Text field and Field hint
  minHeight: 48,
  borderRadius: 14, // radius/md
  borderWidth: 1,
  focusedBorderWidth: 2,
  paddingHorizontal: 16,
  paddingVertical: 8,
  gap: 8, // label, field and the message or hint under it
  messageGap: 8, // error icon to text
  hintGap: 4, // success icon to text
  messageIconSize: 16,

  typography: Typography.body,
  labelTypography: Typography.footnote,
  messageTypography: Typography.footnote,

  background: Palette.white,
  text: Palette.black,
  label: Palette.neutral500, // text/secondary
  hint: Palette.neutral500,
  success: Palette.green800, // feedback/success-text
  border: Palette.neutral300, // border/default
  // Black, so the only colored border is a real error
  focusedBorder: Palette.black,
  errorBorder: Palette.red600,
  placeholder: Palette.neutral500,
  disabledBackground: Palette.neutral100,
  disabledOpacity: 0.5,
} as const;

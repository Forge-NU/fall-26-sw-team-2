import { Palette } from './palette';
import { Typography } from './typography';

// An inline message under a form (Figma: Message): an icon and Subhead text on a tinted fill
export const MessageTokens = {
  paddingHorizontal: 16,
  paddingVertical: 12,
  gap: 8,
  borderRadius: 14, // radius/md
  iconSize: 20,
  typography: Typography.subhead,
  error: { background: Palette.red50, icon: 'red600', text: Palette.red800 },
  success: { background: Palette.green50, icon: 'green600', text: Palette.green800 },
  // A fact about the screen, like a full trip bucket (SHARE-09d)
  info: { background: Palette.neutral100, icon: 'neutral700', text: Palette.neutral700 },
} as const;

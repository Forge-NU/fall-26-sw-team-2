import { Platform } from 'react-native';

import { Palette } from './palette';

// MenuPopover: a pull-down list of choices, like the map's Friends ▾ menu
export const MenuTokens = {
  width: 180,
  itemHeight: 44,
  checkSize: 16,
  itemGap: 10,
  paddingVertical: 6,
  // Stronger than Floating, so the menu reads above the chips and cards
  shadow:
    Platform.select({
      ios: { shadowColor: Palette.black, shadowOpacity: 0.18, shadowRadius: 20, shadowOffset: { width: 0, height: 12 } },
      default: { elevation: 12 },
    }) ?? {},
} as const;

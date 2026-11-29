import { Palette } from './palette';

// FiltersButton: the icon-only Filters button in the search results (MAP-05a)
export const FiltersButtonTokens = {
  size: 36,
  iconSize: 20,
  background: Palette.neutral100, // bg/subtle
  icon: 'neutral500', // icon/inactive, a Palette key for Icon
  onBackground: Palette.coral500, // action/primary
  onIcon: 'white', // icon/on-accent
  // The count badge on its top right corner
  badge: {
    height: 18,
    minWidth: 18,
    borderWidth: 2,
    offsetTop: -5,
    offsetLeft: 24,
    background: Palette.coral500,
    border: Palette.white,
  },
} as const;

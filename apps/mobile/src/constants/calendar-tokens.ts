import { Palette } from './palette';
import { Typography } from './typography';

// The month calendar in New trip, Edit trip and the story date sheet
// (TRIP-01b, TRIP-08, CREATE-06). The ends
// of a range are coral with white text; the days between are a soft coral.
export const CalendarTokens = {
  // Each day is a 44pt tap target, with a small gap between days
  cellSize: 44,
  dayGap: 4,
  dayRadius: 10, // radius/sm
  rowGap: 4,

  dayTypography: Typography.body,
  endTypography: Typography.headline,
  weekdayTypography: Typography.caption,
  monthTypography: Typography.headline,

  dayText: Palette.black,
  endBackground: Palette.coral500, // action/primary
  endText: Palette.white, // text/on-accent
  betweenBackground: Palette.coral100, // bg/accent-subtle
  weekdayText: Palette.neutral500, // text/secondary
  // Days outside the story date's trip (CREATE-06)
  unavailableText: Palette.neutral400, // text/disabled
  legendDot: 12,
} as const;

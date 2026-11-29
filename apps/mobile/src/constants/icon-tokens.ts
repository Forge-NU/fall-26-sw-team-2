// Icon sizes by role, so screens don't pick their own numbers. Chips and
// other kit pieces with their own token files keep theirs (ChipTokens.iconSize).
export const IconSizes = {
  /** Inside small badges: the photo grid's check, ! and remove × */
  badge: 14,
  /** Next to footnote text, and small thumbnails' placeholder */
  inline: 16,
  /** Trailing chevrons and search magnifiers; the Icon default */
  accessory: 18,
  /** The leading icon of a field or list row */
  row: 20,
  /** Standalone actions and selection checks, like the pencil next to a title */
  action: 22,
  /** A big placeholder, like an empty photo card */
  placeholder: 36,
} as const;

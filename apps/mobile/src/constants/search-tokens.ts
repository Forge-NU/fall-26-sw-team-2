// Map tab search (REB-9 #166, frames MAP-05a to 06b): sizes that aren't on the
// spacing scale
export const SearchTokens = {
  // A place row's thumbnail
  thumbnail: 44,
  // The loading skeleton (05g): two rows, a card, then two lines
  skeleton: {
    avatar: 40,
    nameWidth: 168,
    metaWidth: 104,
    cardHeight: 180,
    lineWide: 208,
    lineNarrow: 136,
  },
  // The Filters sheet's inset rows (06a)
  filterRowChevron: 16,
  // How far under its button a menu opens
  menuGap: 4,
} as const;

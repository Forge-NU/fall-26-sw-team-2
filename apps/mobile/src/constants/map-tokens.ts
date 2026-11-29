import { Palette } from './palette';

// The native map's own colors (land, roads, parks, water) for the Google map
// style in components/explore/map-style.ts. The map takes them as hex strings.
// Roads and water use the palette; the rest are tints that only exist on the map.
export const MapStyleColors = {
  land: '#F2EFE8',
  label: '#6E7B76',
  labelHalo: '#F7F5F0',
  countryBorder: '#B8C4BD',
  provinceBorder: '#D3D9D3',
  neighborhoodLabel: '#7D8883',
  manMade: '#E9E5DC',
  natural: '#EFEDE4',
  park: '#D2E2C5',
  road: Palette.white,
  roadEdge: '#E5DFD3',
  highway: '#FBF6EA',
  highwayEdge: '#DDD2BC',
  transitLine: '#D9B99B',
  water: Palette.neutral200,
  waterLabel: '#6C9893',
} as const;

// Sizes on the map tab (#81, MAP-3 #47) that aren't on the spacing scale
export const MapTokens = {
  // Height of the panel's drag area around the handle
  handleZone: 28,
  // The search bar over the map
  searchBarHeight: 52,
  searchIconSize: 20,
  // The Around card's round icon, its rows' thumbnails, and the chevron
  aroundIcon: 40,
  aroundIconGlyph: 22,
  aroundChevron: 20,
  thumbnail: 44,
  // The place sheet: its close button, the rating line's star and the photo strip
  closeButton: 32,
  closeGlyph: 18,
  ratingStar: 16,
  photo: { width: 120, height: 150 },
  // One traveler's map (MAP-4 #95, frames 08a and 08b): the person chip and
  // the empty card's icon badge
  personChip: { height: 40, clear: 16 },
  emptyBadge: 64,
  emptyGlyph: 28,
  // Pins are drawn into a fixed frame, so their sizes are fixed too
  pin: {
    frameWidth: 150,
    labelHeight: 16,
    labelGap: 2,
    bubbleHeight: 28,
    bubblePaddingLeft: 8,
    bubblePaddingRight: 10,
    starSize: 12,
    tailWidth: 10,
    tailHeight: 6,
    // An unrated place, a dropped pin or a place not yet on Yuji
    dot: 26,
    dotInner: 9,
    dotBorder: 3,
    // The tapped place, under the open sheet
    selectedDot: 22,
    cluster: 40,
    // Room around the marker so its shadow isn't clipped
    padding: 4,
    // Keeps pin labels readable over busy map tiles (white, nearly opaque)
    halo: 'rgba(255, 255, 255, 0.95)',
  },
} as const;

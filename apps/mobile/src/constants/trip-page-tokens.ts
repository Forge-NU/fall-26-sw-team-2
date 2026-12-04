import { Palette } from './palette';

// The trip page (TRIP-02 to TRIP-07, SHARE-01, SHARE-07) and Publish (TRIP-10)
export const TripPageTokens = {
  // Title, byline and the Posts | Bucket switch
  header: {
    paddingBottom: 12,
    gap: 12,
    titleGap: 8,
  },
  byline: {
    gap: 8,
    faceRing: 2,
    faceOverlap: -4,
    maxFaces: 3,
    chevronSize: 20,
  },
  // Day chip bar: sticks under the nav bar on the Posts side
  chipBar: {
    height: 50,
    paddingTop: 8,
    paddingBottom: 10,
    gap: 8,
  },
  days: {
    paddingTop: 16,
    paddingBottom: 24,
    gap: 20, // between days
  },
  day: {
    gap: 20, // day title, stories, posts
    groupGap: 32, // between places
    placeGap: 16, // place heading and its posts
    postGap: 8, // media, caption and stars
    pinSize: 16,
    placeHeadingGap: 6,
    placeHeadingHeight: 44,
  },
  post: {
    mediaHeight: 300,
  },
  // TRIP-03: an empty trip, for its owner
  addTile: {
    height: 220,
    borderRadius: 20, // radius/lg
    borderColor: Palette.neutral300, // border/default
    background: Palette.neutral100, // bg/subtle
    gap: 12,
    plusSize: 44,
    plusRadius: 14, // radius/md
    plusIconSize: 24,
  },
  footer: {
    paddingTop: 12,
    gap: 12,
  },
  // TRIP-07
  draftsBanner: {
    minHeight: 64,
    borderRadius: 14, // radius/md
    padding: 16,
    gap: 12,
    iconSize: 20,
  },
  // SHARE-08 to 09d: the Bucket's rows, note box and Edit note sheet
  bucket: {
    listPaddingTop: 8,
    rowPaddingVertical: 16,
    rowGap: 8, // the name block and the note
    titleGap: 2, // name and area
    noteRadius: 10, // radius/sm
    notePaddingHorizontal: 10,
    notePaddingVertical: 8,
    bannerMarginBottom: 8,
    emptyMarginTop: 40,
    noteInputMinHeight: 84,
    sheetGap: 8, // the field and its counter
  },
  // TRIP-10
  publish: {
    gap: 24,
    summaryGap: 4,
    previewGap: 12,
    tileGap: 8,
    tileHeight: 80,
    tileRadius: 10, // radius/sm
    noticeRadius: 14, // radius/md
    noticePadding: 16,
    noticeGap: 12,
    noticeIconSize: 20,
    barPaddingTop: 12,
  },
} as const;

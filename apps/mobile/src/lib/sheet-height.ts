/**
 * How much of a form sheet's content is on screen at a detent, from the height
 * React laid the content out at.
 *
 * At a smaller detent, iOS can leave a sheet's content laid out at the largest
 * detent's height and cut it off at the bottom, so anything centered or pinned
 * to the bottom (an empty state, a composer) lands below the visible part.
 * Content that's laid out well past this detent's height is treated as
 * laid out full and cut off; content that's already about this detent's height
 * is taken as is.
 *
 * `detent` is the fraction from `sheetAllowedDetents`, and `maxHeight` is
 * about how tall the sheet is at full height (the window less the top inset).
 */
export function visibleSheetHeight({
  layoutHeight,
  detent,
  maxHeight,
}: {
  layoutHeight: number;
  detent: number;
  maxHeight: number;
}): number {
  if (detent >= 1 || layoutHeight <= 0) return layoutHeight;
  // Halfway between this detent's height and full height
  const laidOutFull = layoutHeight > maxHeight * ((1 + detent) / 2);
  return laidOutFull ? Math.round(layoutHeight * detent) : layoutHeight;
}

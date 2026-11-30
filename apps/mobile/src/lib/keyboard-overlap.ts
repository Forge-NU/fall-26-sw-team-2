/**
 * How many points of a view the keyboard covers, from the view's bottom edge
 * and the keyboard's top edge, both in window coordinates. 0 when the keyboard
 * sits below the view.
 */
export function keyboardOverlap(viewBottom: number, keyboardTop: number): number {
  return Math.max(0, Math.round(viewBottom - keyboardTop));
}

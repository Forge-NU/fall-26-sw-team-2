// iOS can't present a screen while a sheet is still on screen: a modal route
// pushed as a sheet closes is dropped. BottomSheet counts the sheets that are
// up, and afterSheetsClose runs an action once the last one has gone.

let open = 0;
let waiting: (() => void)[] = [];

/** BottomSheet calls this when its sheet is presented. */
export function sheetOpened() {
  open += 1;
}

/** BottomSheet calls this once its sheet has finished dismissing. */
export function sheetDismissed() {
  open = Math.max(0, open - 1);
  if (open > 0) return;
  const run = waiting;
  waiting = [];
  for (const action of run) action();
}

/** Runs `action` now if no sheet is up, otherwise right after the last one closes. */
export function afterSheetsClose(action: () => void) {
  if (open === 0) action();
  else waiting.push(action);
}

/** For tests. */
export function resetSheetQueue() {
  open = 0;
  waiting = [];
}

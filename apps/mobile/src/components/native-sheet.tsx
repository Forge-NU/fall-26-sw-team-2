import type { NativeSheetProps } from './native-sheet.types';

/** Only iOS has the system sheet; BottomSheet uses a Modal everywhere else. */
export function NativeSheet(_props: NativeSheetProps): null {
  return null;
}

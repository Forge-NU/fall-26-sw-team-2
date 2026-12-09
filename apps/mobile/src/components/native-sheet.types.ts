import type { ReactElement } from 'react';

export type NativeSheetProps = {
  presented: boolean;
  grouped: boolean;
  onClose: () => void;
  onDismiss: () => void;
  children: ReactElement;
};

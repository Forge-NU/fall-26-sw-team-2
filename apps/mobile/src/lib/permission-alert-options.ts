import type { ConfirmActionOptions } from '@/lib/confirm';

export type PermissionKind = 'photos' | 'camera' | 'location';
const titles: Record<PermissionKind, string> = {
  photos: 'Photo access is off', camera: 'Camera access is off', location: 'Location is off',
};

export function createPermissionAlert({ confirm, openSettings, failed }: {
  confirm: (options: ConfirmActionOptions) => void;
  openSettings: () => Promise<unknown>;
  failed: () => void;
}) {
  let showing = false;
  return (permission: PermissionKind) => {
    if (showing) return;
    showing = true;
    confirm({
      title: titles[permission],
      message: 'You can enable access for Yuji in Settings.',
      confirmLabel: 'Open Settings',
      cancelLabel: 'Not now',
      onCancel: () => { showing = false; },
      onConfirm: () => {
        showing = false;
        void openSettings().catch(failed);
      },
    });
  };
}

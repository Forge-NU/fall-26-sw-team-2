import { Linking } from 'react-native';
import { confirmAction } from '@/lib/confirm';
import { createPermissionAlert } from '@/lib/permission-alert-options';
import { showToast } from '@/lib/toast';

export const showPermissionAlert = createPermissionAlert({
  confirm: confirmAction,
  openSettings: () => Linking.openSettings(),
  failed: () => { showToast({ message: "Couldn't open Settings. Open it from your home screen.", variant: 'error' }); },
});

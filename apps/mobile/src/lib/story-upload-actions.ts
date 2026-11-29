import { ActionSheetIOS, Alert, Platform } from 'react-native';

import { discardStoryUpload, retryStoryUpload } from '@/lib/story-upload-queue';

const TITLE = "Your story didn't post";

/**
 * Try again or Discard for a story that failed to post, from its bubble in the
 * stories bar (frame FEED-04e). The kit has no action sheet, so this is iOS's
 * own, and an alert with the same choices on Android.
 */
export function showFailedStoryActions(uploadId: string) {
  if (Platform.OS === 'ios') {
    ActionSheetIOS.showActionSheetWithOptions(
      {
        title: TITLE,
        options: ['Try again', 'Discard story', 'Cancel'],
        destructiveButtonIndex: 1,
        cancelButtonIndex: 2,
      },
      (index) => {
        if (index === 0) retryStoryUpload(uploadId);
        if (index === 1) discardStoryUpload(uploadId);
      },
    );
    return;
  }
  Alert.alert(TITLE, undefined, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Discard story', style: 'destructive', onPress: () => discardStoryUpload(uploadId) },
    { text: 'Try again', onPress: () => retryStoryUpload(uploadId) },
  ]);
}

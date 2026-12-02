import { ActionSheetIOS, Alert, Platform } from 'react-native';

const TITLE = 'Profile photo';

type PhotoChoices = {
  /** Shows Remove photo */
  hasPhoto: boolean;
  onTake: () => void;
  onChoose: () => void;
  onRemove: () => void;
};

/**
 * Edit profile's photo choices (PROF-07a): Take photo, Choose from library and,
 * when there is one, Remove photo. iOS's own action sheet, and an alert with
 * the same choices on Android, like showFailedStoryActions. Android's alert
 * shows at most three buttons, so with Remove photo there's no Cancel button;
 * back or a tap outside dismisses it instead.
 */
export function showProfilePhotoChoices({ hasPhoto, onTake, onChoose, onRemove }: PhotoChoices) {
  if (Platform.OS === 'ios') {
    const options = ['Take photo', 'Choose from library', ...(hasPhoto ? ['Remove photo'] : []), 'Cancel'];
    ActionSheetIOS.showActionSheetWithOptions(
      {
        title: TITLE,
        options,
        destructiveButtonIndex: hasPhoto ? 2 : undefined,
        cancelButtonIndex: options.length - 1,
      },
      (index) => {
        if (index === 0) onTake();
        if (index === 1) onChoose();
        if (hasPhoto && index === 2) onRemove();
      },
    );
    return;
  }
  Alert.alert(
    TITLE,
    undefined,
    [
      { text: 'Take photo', onPress: onTake },
      { text: 'Choose from library', onPress: onChoose },
      hasPhoto ? { text: 'Remove photo', style: 'destructive', onPress: onRemove } : { text: 'Cancel', style: 'cancel' },
    ],
    { cancelable: true },
  );
}

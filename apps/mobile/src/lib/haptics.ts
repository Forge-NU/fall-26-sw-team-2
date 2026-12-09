// The app's three haptics. Fire and forget: a device without a Taptic Engine,
// or one with system haptics off, just does nothing.
import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

const enabled = Platform.OS === 'ios';

function fire(run: () => Promise<void>) {
  if (!enabled) return;
  run().catch(() => {});
}

/** A light tap: buttons, cards, saving. */
export function tap() {
  fire(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light));
}

/** A selection tick: a segment, tab or toggle changing. */
export function selection() {
  fire(() => Haptics.selectionAsync());
}

/** Something the user made went through: a trip, post or story. */
export function success() {
  fire(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success));
}

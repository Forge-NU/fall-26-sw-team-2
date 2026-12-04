import { useEffect, useState } from 'react';
import { Dimensions, Keyboard, Platform, type KeyboardEvent } from 'react-native';

import { keyboardOverlap } from '@/lib/keyboard-overlap';

/**
 * How far the keyboard reaches up from the bottom of the screen, for padding a
 * view that runs to the bottom edge (a form sheet, or a full screen) so its
 * pinned input stays above the keyboard. 0 while the keyboard is down.
 *
 * It doesn't measure the view: inside a native form sheet, KeyboardAvoidingView
 * and measureInWindow both see the sheet's top as y = 0, so in a half-height
 * sheet they think the keyboard misses it. A sheet always runs to the bottom
 * of the screen, so the keyboard covers exactly its own height of it.
 *
 * iOS only: Android resizes the window for the keyboard itself.
 */
export function useKeyboardInset(): number {
  const [inset, setInset] = useState(0);

  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    const show = (event: KeyboardEvent) => {
      Keyboard.scheduleLayoutAnimation(event);
      setInset(keyboardOverlap(Dimensions.get('window').height, event.endCoordinates.screenY));
    };
    const subscriptions = [
      Keyboard.addListener('keyboardWillShow', show),
      Keyboard.addListener('keyboardWillChangeFrame', show),
      Keyboard.addListener('keyboardWillHide', (event) => {
        Keyboard.scheduleLayoutAnimation(event);
        setInset(0);
      }),
    ];
    return () => subscriptions.forEach((subscription) => subscription.remove());
  }, []);

  return inset;
}

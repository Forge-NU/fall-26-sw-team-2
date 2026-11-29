import { useIsFocused } from 'expo-router';
import { useState } from 'react';

/**
 * True from the first time the screen is focused, and stays true. Native tabs
 * mount every tab at launch, so a tab can wait on this before doing work the
 * user should only see when they open it.
 */
export function useFirstFocus() {
  const focused = useIsFocused();
  const [opened, setOpened] = useState(focused);
  // Set during render rather than in an effect, so the first focused render
  // already shows the content
  if (focused && !opened) setOpened(true);
  return opened || focused;
}

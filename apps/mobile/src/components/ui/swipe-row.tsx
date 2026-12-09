import { useState, type ReactNode } from 'react';
import { Animated, PanResponder, Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/app-text';
import { PlaceListTokens as T } from '@/constants/place-list-tokens';
import { Colors } from '@/constants/theme';

type SwipeRowProps = {
  /** What tapping the revealed Remove does. The row slides back first. */
  onRemove: () => void;
  /** False: the row doesn't swipe, for a row you can't remove */
  enabled?: boolean;
  children: ReactNode;
};

/**
 * A list row that swipes left to reveal Remove (SAVED-03b, SHARE-09b). No
 * menu or confirm alert. VoiceOver users can't swipe it open, so the hidden
 * button is left out for them and the row's own content must offer a
 * "remove" accessibility action instead.
 */
export function SwipeRow({ onRemove, enabled = true, children }: SwipeRowProps) {
  const [{ x, pan, settle }] = useState(createSwipe);
  if (!enabled) return <View>{children}</View>;

  return (
    <View style={styles.swipe}>
      <Pressable
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        onPress={() => {
          settle(0);
          onRemove();
        }}
        style={styles.remove}>
        <AppText variant="headline" color="onAccent">
          Remove
        </AppText>
      </Pressable>
      {/* The row narrows from the right rather than sliding, so its name stays
          put and truncates while the trailing control moves up to Remove */}
      <Animated.View {...pan.panHandlers} style={{ marginRight: Animated.multiply(x, -1) }}>
        {children}
      </Animated.View>
    </View>
  );
}

// The gesture owns mutable offsets outside React's render state.
function createSwipe() {
  // How far the row is open, 0 to -removeWidth
  const x = new Animated.Value(0);
  let start = 0;
  let offset = 0;
  const settle = (value: number) => {
    offset = value;
    Animated.spring(x, {
      toValue: value,
      useNativeDriver: false,
      damping: T.damping,
      stiffness: T.stiffness,
    }).start();
  };
  const pan = PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) =>
      Math.abs(g.dx) > T.dragThreshold && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
    onPanResponderGrant: () => {
      start = offset;
    },
    onPanResponderMove: (_, g) => x.setValue(Math.max(-T.removeWidth, Math.min(0, start + g.dx))),
    onPanResponderRelease: (_, g) => settle(start + g.dx < -T.removeWidth / 2 ? -T.removeWidth : 0),
    onPanResponderTerminate: () => settle(0),
  });
  return { x, pan, settle };
}

const styles = StyleSheet.create({
  swipe: { overflow: 'hidden' },
  remove: {
    position: 'absolute',
    right: 0,
    top: 0,
    bottom: 0,
    width: T.removeWidth,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.light.error,
  },
});

import { type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';

import { AppText } from '@/components/ui/app-text';
import { MotionTokens } from '@/constants/motion-tokens';
import { PlaceListTokens as T } from '@/constants/place-list-tokens';
import { Colors } from '@/constants/theme';
import { useMotion } from '@/hooks/use-motion';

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
  const { reduceMotion } = useMotion();
  // How far the row is open, 0 to -removeWidth
  const x = useSharedValue(0);
  const start = useSharedValue(0);

  /** Snaps open or shut: the soft spring carrying the finger's speed, or a short timing with Reduce Motion on */
  const settle = (to: number, velocity = 0) => {
    'worklet';
    x.set(
      reduceMotion
        ? withTiming(to, { duration: MotionTokens.duration.fade })
        : withSpring(to, { ...MotionTokens.spring.soft, velocity }),
    );
  };

  const pan = usePanGesture({
    enabled,
    // Horizontal drags only, so the list still scrolls
    activeOffsetX: [-T.dragThreshold, T.dragThreshold],
    failOffsetY: [-T.dragThreshold, T.dragThreshold],
    onActivate: () => {
      'worklet';
      start.set(x.get());
    },
    onUpdate: (e) => {
      'worklet';
      x.set(Math.max(-T.removeWidth, Math.min(0, start.get() + e.translationX)));
    },
    onDeactivate: (e) => {
      'worklet';
      if (e.canceled) {
        settle(0);
        return;
      }
      // A flick opens or shuts it whatever the distance
      const projected = x.get() + e.velocityX * 0.15;
      settle(projected < -T.removeWidth / 2 ? -T.removeWidth : 0, e.velocityX);
    },
  });

  // The row narrows from the right rather than sliding, so its name stays
  // put and truncates while the trailing control moves up to Remove
  const rowStyle = useAnimatedStyle(() => ({ marginRight: -x.get() }));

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
      <GestureDetector gesture={pan}>
        <Animated.View style={rowStyle}>{children}</Animated.View>
      </GestureDetector>
    </View>
  );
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

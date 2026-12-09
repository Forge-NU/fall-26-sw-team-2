import { Pressable } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { MotionTokens as M } from '@/constants/motion-tokens';

// The press squish: buttons and cards shrink to 96% the instant a finger
// lands and spring back on release with a small overshoot. With Reduce
// Motion on, they dim instead of moving.

export const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export function usePressScale(enabled = true) {
  const reduceMotion = useReducedMotion();
  const pressed = useSharedValue(0);

  const animatedStyle = useAnimatedStyle(() =>
    reduceMotion
      ? { opacity: 1 - pressed.value * (1 - M.pressedOpacity) }
      : { transform: [{ scale: 1 - pressed.value * (1 - M.pressScale) }] },
  );

  return {
    animatedStyle,
    pressIn: () => {
      if (!enabled) return;
      pressed.value = reduceMotion
        ? withTiming(1, { duration: M.duration.pressIn })
        : withSpring(1, M.spring.snappy);
    },
    pressOut: () => {
      pressed.value = reduceMotion
        ? withTiming(0, { duration: M.duration.pressOut })
        : withSpring(0, M.spring.snappy);
    },
  };
}

import { type ReactNode, useEffect, useRef } from 'react';
import { type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';

import { useMotion } from '@/hooks/use-motion';
import { tap } from '@/lib/haptics';

/**
 * Pops its children once, with a light haptic, when `on` turns true: saving a
 * place, liking, following, accepting an invite. Never on first render, and
 * never when it turns false. With Reduce Motion on there's only the haptic.
 */
export function Pop({
  on,
  haptic = true,
  style,
  children,
}: {
  on: boolean;
  haptic?: boolean;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const scale = usePop(on, haptic);
  const animatedStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return <Animated.View style={[style, animatedStyle]}>{children}</Animated.View>;
}

/** The scale value behind Pop, for components that already animate a view. */
export function usePop(on: boolean, haptic = true) {
  const { pop } = useMotion();
  const scale = useSharedValue(1);
  const was = useRef(on);
  useEffect(() => {
    if (on && !was.current) {
      scale.value = pop();
      if (haptic) tap();
    }
    was.current = on;
  }, [on, haptic, pop, scale]);
  return scale;
}

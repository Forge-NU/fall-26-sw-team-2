import { useEffect } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import Animated, { interpolateColor, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';

import { Palette, Radii, Spacing } from '@/constants/theme';
import { useMotion } from '@/hooks/use-motion';
import { selection } from '@/lib/haptics';

type ToggleProps = {
  value: boolean;
  onValueChange: (value: boolean) => void;
  accessibilityLabel: string;
};

const TRACK_WIDTH = 36;
const KNOB = 18;
const TRAVEL = TRACK_WIDTH - KNOB - Spacing.half * 2;

/** 36x22 switch from the story composer wireframe. The knob glides across with a small overshoot. */
export function Toggle({ value, onValueChange, accessibilityLabel }: ToggleProps) {
  const { springTo } = useMotion();
  const on = useSharedValue(value ? 1 : 0);
  useEffect(() => {
    on.value = springTo(value ? 1 : 0);
  }, [value, on, springTo]);

  const trackStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(Math.min(Math.max(on.value, 0), 1), [0, 1], [Palette.neutral300, Palette.coral500]),
  }));
  const knobStyle = useAnimatedStyle(() => ({ transform: [{ translateX: on.value * TRAVEL }] }));

  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ checked: value }}
      hitSlop={8}
      onPress={() => {
        selection();
        onValueChange(!value);
      }}>
      <Animated.View style={[styles.track, trackStyle]}>
        <Animated.View style={[styles.knob, knobStyle]} />
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  track: {
    width: TRACK_WIDTH,
    height: 22,
    borderRadius: Radii.circle,
    padding: Spacing.half,
    justifyContent: 'center',
  },
  knob: {
    width: KNOB,
    height: KNOB,
    borderRadius: Radii.circle,
    backgroundColor: Palette.white,
  },
});

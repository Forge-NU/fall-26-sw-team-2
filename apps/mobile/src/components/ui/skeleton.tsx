import { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Platform, StyleSheet, type DimensionValue, type StyleProp, type ViewStyle } from 'react-native';
import { MotionTokens } from '@/constants/motion-tokens';
import { SkeletonTokens as T } from '@/constants/skeleton-tokens';

export type SkeletonProps = {
  width?: DimensionValue;
  height?: DimensionValue;
  circle?: boolean;
  animate?: boolean;
  /**
   * How long it stays hidden after mounting, in ms. A load that finishes
   * sooner never shows a skeleton, so the content doesn't follow a flash.
   */
  delay?: number;
  style?: StyleProp<ViewStyle>;
};

export function Skeleton({ width = '100%', height = T.height, circle = false, animate = true, delay = MotionTokens.skeletonDelay, style }: SkeletonProps) {
  const [opacity] = useState(() => new Animated.Value(delay > 0 ? 0 : T.maxOpacity));
  const [shown, setShown] = useState(delay <= 0);
  const [reduceMotion, setReduceMotion] = useState(true);

  useEffect(() => {
    let active = true;
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    void AccessibilityInfo.isReduceMotionEnabled().then(value => {
      if (active) setReduceMotion(value);
    }).catch(() => { /* Keep the static fallback if preference is unavailable. */ });
    return () => { active = false; subscription.remove(); };
  }, []);

  useEffect(() => {
    if (shown) return;
    const timer = setTimeout(() => setShown(true), delay);
    return () => clearTimeout(timer);
  }, [shown, delay]);

  useEffect(() => {
    if (!shown) return;
    if (!animate || reduceMotion) { opacity.setValue(T.maxOpacity); return; }
    // Fades in from hidden, then pulses
    const animation = Animated.sequence([
      Animated.timing(opacity, { toValue: T.maxOpacity, duration: MotionTokens.duration.fade, useNativeDriver: Platform.OS !== 'web', isInteraction: false }),
      Animated.loop(Animated.sequence([
        Animated.timing(opacity, { toValue: T.minOpacity, duration: T.duration, useNativeDriver: Platform.OS !== 'web', isInteraction: false }),
        Animated.timing(opacity, { toValue: T.maxOpacity, duration: T.duration, useNativeDriver: Platform.OS !== 'web', isInteraction: false }),
      ])),
    ]);
    animation.start();
    return () => { animation.stop(); opacity.setValue(T.maxOpacity); };
  }, [shown, animate, reduceMotion, opacity]);

  return <Animated.View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
    style={[styles.block, { width, height, borderRadius: circle && typeof height === 'number' ? height / 2 : T.radius, opacity }, style]} />;
}

const styles = StyleSheet.create({ block: { backgroundColor: T.background } });

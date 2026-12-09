import { useEffect, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  GestureDetector,
  useExclusiveGestures,
  usePanGesture,
  useTapGesture,
} from 'react-native-gesture-handler';
import Animated, {
  type SharedValue,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { MapTokens } from '@/constants/map-tokens';
import { MotionTokens } from '@/constants/motion-tokens';
import { ShadowTokens } from '@/constants/shadow-tokens';
import { SheetTokens } from '@/constants/sheet-tokens';
import { Palette, Radii, Spacing } from '@/constants/theme';
import { useMotion } from '@/hooks/use-motion';

interface Props {
  /** Owned by the screen so map controls can move with the sheet. */
  height: SharedValue<number>;
  /** Heights in points, smallest first, e.g. [half, full]. */
  snapPoints: number[];
  snapIndex: number;
  /** Change this when the sheet shows new content to replay the open animation. */
  contentKey: string;
  onDismiss: () => void;
  footer?: ReactNode;
  children: ReactNode;
}

/** How far ahead, in seconds, a flick's speed carries the sheet when picking a detent */
const PROJECT_SECONDS = 0.15;

export function Sheet({ height, snapPoints, snapIndex, contentKey, onDismiss, footer, children }: Props) {
  const { reduceMotion } = useMotion();
  const snaps = useSharedValue(snapPoints);
  const start = useSharedValue(0);

  useEffect(() => {
    snaps.set(snapPoints);
  }, [snaps, snapPoints]);

  /** Settles on a height: the soft spring carrying the finger's speed, or a fade-length timing with Reduce Motion on */
  const settle = (to: number, velocity = 0) => {
    'worklet';
    height.set(
      reduceMotion
        ? withTiming(to, { duration: MotionTokens.duration.fade })
        : withSpring(to, { ...MotionTokens.spring.soft, velocity }),
    );
  };

  const target = snapPoints[Math.min(snapIndex, snapPoints.length - 1)];
  useEffect(() => {
    settle(target);
    // Replays when the content changes, even at the same height
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contentKey, target, height, reduceMotion]);

  // Drag the handle to resize, flick down to close, tap to toggle half/full
  const pan = usePanGesture({
    minDistance: 4,
    onBegin: () => {
      'worklet';
      cancelAnimation(height);
      start.set(height.get());
    },
    onUpdate: (e) => {
      'worklet';
      const max = snaps.get()[snaps.get().length - 1];
      height.set(Math.max(0, Math.min(max, start.get() - e.translationY)));
    },
    onDeactivate: (e) => {
      'worklet';
      const points = snaps.get();
      const projected = height.get() - e.velocityY * PROJECT_SECONDS;
      if (projected < points[0] * 0.6) {
        scheduleOnRN(onDismiss);
        return;
      }
      const next = points.reduce(
        (best, pt) => (Math.abs(pt - projected) < Math.abs(best - projected) ? pt : best),
        points[0],
      );
      // Dragging up makes the height grow, so the spring starts with the finger's speed flipped
      settle(next, -e.velocityY);
    },
  });

  const tap = useTapGesture({
    onDeactivate: (e) => {
      'worklet';
      if (e.canceled) return;
      const points = snaps.get();
      const max = points[points.length - 1];
      settle(height.get() >= max - 4 ? points[0] : max);
    },
  });

  const gesture = useExclusiveGestures(pan, tap);
  const sheetStyle = useAnimatedStyle(() => ({ height: height.get() }));

  return (
    <Animated.View style={[styles.sheet, sheetStyle]}>
      <GestureDetector gesture={gesture}>
        <View style={styles.grabZone} accessibilityLabel="Resize panel" accessibilityRole="adjustable">
          <View style={styles.grabber} />
        </View>
      </GestureDetector>
      <View style={styles.body}>{children}</View>
      {footer ? <View style={styles.footer}>{footer}</View> : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  // Same corners, handle and background as BottomSheet, but it stays open over the map
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    overflow: 'hidden',
    borderTopLeftRadius: SheetTokens.radius,
    borderTopRightRadius: SheetTokens.radius,
    backgroundColor: SheetTokens.background,
    ...ShadowTokens.floating,
  },
  grabZone: { height: MapTokens.handleZone, alignItems: 'center', justifyContent: 'center' },
  grabber: {
    width: SheetTokens.handle.width,
    height: SheetTokens.handle.height,
    borderRadius: Radii.circle,
    backgroundColor: SheetTokens.handle.color,
  },
  body: { flex: 1 },
  footer: {
    paddingHorizontal: SheetTokens.paddingHorizontal,
    paddingTop: Spacing.two,
    paddingBottom: Spacing.three,
    borderTopWidth: 1,
    borderTopColor: Palette.peach,
    backgroundColor: SheetTokens.background,
  },
});

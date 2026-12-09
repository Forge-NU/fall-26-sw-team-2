import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import { Icon } from '@/components/icon';
import { AppText } from '@/components/ui/app-text';
import { initialsOf } from '@/components/ui/avatar';
import { Skeleton } from '@/components/ui/skeleton';
import { AvatarTokens } from '@/constants/avatar-tokens';
import { StoryTokens } from '@/constants/story-tokens';
import { Colors, Spacing } from '@/constants/theme';
import { Typography } from '@/constants/typography';
import { imageSource } from '@/lib/image-source';

const { bubble } = StoryTokens;
const colors = Colors.light;

export type StoryBubbleState = 'unseen' | 'seen' | 'own' | 'posting' | 'failed';

type StoryBubbleProps = {
  state: StoryBubbleState;
  /** Under the bubble: a first name, "Your story", "Posting your story…" or "Try again" */
  label: string;
  /** In the circle: the person's photo, or the story being posted */
  photoUri?: string | null;
  /** Their full name, for initials when there's no photo */
  name?: string;
  accessibilityLabel: string;
  onPress?: () => void;
  /** The + on your own bubble (also while posting), which starts a new story */
  onAddPress?: () => void;
  /** Failed stories waiting, shown on the ! badge when more than one */
  failedCount?: number;
};

/**
 * One bubble in the stories bar (#27 FEED-2, "Story bubble" in the v2
 * wireframes): Unseen has a coral ring, Seen a thin grey one, your own has a
 * + badge, Posting a spinning ring and Failed a red ring with a ! badge.
 */
export function StoryBubble({
  state,
  label,
  photoUri,
  name = '',
  accessibilityLabel,
  onPress,
  onAddPress,
  failedCount = 1,
}: StoryBubbleProps) {
  return (
    <View style={styles.bubble}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        disabled={!onPress}
        onPress={onPress}
        style={({ pressed }) => [styles.ring, ringStyle(state), pressed && styles.pressed]}>
        {state === 'posting' ? <SpinningArc /> : null}
        <View style={styles.avatar}>
          {photoUri ? (
            <Image source={imageSource(photoUri)} style={StyleSheet.absoluteFill} contentFit="cover" />
          ) : initialsOf(name) ? (
            <Text accessible={false} numberOfLines={1} style={styles.initials}>
              {initialsOf(name)}
            </Text>
          ) : (
            <Ionicons
              name="person-outline"
              size={bubble.avatar * 0.5}
              color={AvatarTokens.iconColor}
              accessible={false}
            />
          )}
        </View>
      </Pressable>
      {onAddPress && (state === 'own' || state === 'posting') ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="New story"
          hitSlop={Spacing.one}
          onPress={onAddPress}
          style={[styles.badge, styles.addBadge]}>
          <Icon name="plus" size={bubble.badgeIcon} color="white" />
        </Pressable>
      ) : null}
      {state === 'failed' ? (
        <View pointerEvents="none" style={[styles.badge, styles.failedBadge]}>
          <AppText variant="caption" color="onAccent">
            {failedCount > 1 ? Math.min(failedCount, 9) : '!'}
          </AppText>
        </View>
      ) : null}
      <AppText
        variant="caption"
        color={state === 'seen' ? 'textSecondary' : state === 'failed' ? 'error' : 'text'}
        numberOfLines={1}
        style={styles.label}>
        {label}
      </AppText>
    </View>
  );
}

function ringStyle(state: StoryBubbleState) {
  switch (state) {
    case 'unseen':
      return { borderWidth: bubble.ringWidth, borderColor: colors.primary };
    case 'seen':
      return { borderWidth: bubble.seenRingWidth, borderColor: colors.borderStrong };
    case 'posting':
      return { borderWidth: bubble.ringWidth, borderColor: colors.borderStrong };
    case 'failed':
      return { borderWidth: bubble.ringWidth, borderColor: colors.error };
    case 'own':
      return null;
  }
}

// The posting ring: a coral arc going round the grey ring. The upload queue
// doesn't report a percentage, so it spins rather than fills. With Reduce
// Motion it stays still.
function SpinningArc() {
  const reduceMotion = useReducedMotion();
  const turn = useSharedValue(0);
  useEffect(() => {
    if (reduceMotion) return;
    turn.value = withRepeat(withTiming(360, { duration: 1100, easing: Easing.linear }), -1);
    return () => cancelAnimation(turn);
  }, [reduceMotion, turn]);
  const spin = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value}deg` }] }));
  return <Animated.View pointerEvents="none" style={[styles.arc, spin]} />;
}

/** A grey bubble while the bar loads (frame FEED-04b). */
export function StoryBubbleSkeleton() {
  return (
    <View style={styles.bubble}>
      <Skeleton circle width={bubble.ring} height={bubble.ring} />
      <Skeleton width={bubble.avatar - Spacing.three} height={Spacing.two} style={styles.label} />
    </View>
  );
}

const styles = StyleSheet.create({
  bubble: {
    width: bubble.width,
    alignItems: 'center',
    gap: Spacing.one,
  },
  ring: {
    width: bubble.ring,
    height: bubble.ring,
    borderRadius: bubble.ring / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.7,
  },
  avatar: {
    width: bubble.avatar,
    height: bubble.avatar,
    borderRadius: bubble.avatar / 2,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accentSubtle,
  },
  initials: {
    ...Typography.title,
    color: AvatarTokens.iconColor,
  },
  arc: {
    position: 'absolute',
    top: -bubble.ringWidth,
    left: -bubble.ringWidth,
    width: bubble.ring,
    height: bubble.ring,
    borderRadius: bubble.ring / 2,
    borderWidth: bubble.ringWidth,
    borderColor: 'transparent',
    borderTopColor: colors.primary,
    borderRightColor: colors.primary,
  },
  badge: {
    position: 'absolute',
    // From the bubble's left edge: centre the 72 ring in 76, then the offset
    left: (bubble.width - bubble.ring) / 2 + bubble.badgeOffset,
    top: bubble.badgeOffset,
    width: bubble.badge,
    height: bubble.badge,
    borderRadius: bubble.badge / 2,
    borderWidth: bubble.badgeBorder,
    borderColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addBadge: {
    backgroundColor: colors.primary,
  },
  failedBadge: {
    backgroundColor: colors.error,
  },
  label: {
    maxWidth: bubble.width,
  },
});

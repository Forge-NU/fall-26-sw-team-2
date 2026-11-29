import { useRef, useState } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedReaction,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import type { FeedWheelPost } from 'shared-types';

import { AppText } from '@/components/ui/app-text';
import { Media } from '@/components/ui/media';
import { Radii, Spacing } from '@/constants/theme';
import { TripCardTokens } from '@/constants/trip-card-tokens';

const { wheel } = TripCardTokens;
// Steps from the middle, for the interpolations below: -2 … 2
const STEPS = [-2, -1, 0, 1, 2];
const mirror = (values: readonly number[], sign = 1) => [
  sign * values[2],
  sign * values[1],
  values[0],
  values[1],
  values[2],
];
// Worked out here, on the JS thread: the animated style runs on the UI
// thread, where only worklets can be called, so it only reads these arrays
const OPACITY = mirror(wheel.opacity);
const DROP_Y = mirror(wheel.dropY);
const ROTATE_DEG = mirror(wheel.rotateDeg, -1);
const SCALE = mirror(wheel.scale);
const PULL_X = [wheel.outerPull, 0, 0, 0, -wheel.outerPull];
const SPACING = wheel.spacing;

type TripWheelProps = {
  posts: readonly FeedWheelPost[];
  /** A tap on a post. Every post is tappable, not only the middle one. */
  onPostPress?: (post: FeedWheelPost) => void;
  style?: StyleProp<ViewStyle>;
};

/**
 * The trip card's wheel of posts (#27 FEED-2): scrolls sideways and snaps,
 * the middle post biggest and its neighbours smaller, tilted and dimmed by
 * how far they are from the middle, with the middle post's place under it.
 * Scrolling drives the transforms on the UI thread (Reanimated).
 */
export function TripWheel({ posts, onPostPress, style }: TripWheelProps) {
  // Opens on the middle post, so there are posts either side like the frame:
  // the 2nd of 3, the 3rd of 5, the 2nd of 4
  const start = Math.floor((posts.length - 1) / 2);
  const [width, setWidth] = useState(0);
  const [middle, setMiddle] = useState(start);
  const scrollX = useSharedValue(start * SPACING);
  const scrollRef = useRef<Animated.ScrollView>(null);
  const placed = useRef(false);

  const onScroll = useAnimatedScrollHandler((event) => {
    scrollX.value = event.contentOffset.x;
  });
  // The place under the wheel follows whichever post is nearest the middle
  useAnimatedReaction(
    () => Math.round(scrollX.value / SPACING),
    (index, previous) => {
      if (index !== previous) scheduleOnRN(setMiddle, index);
    },
  );

  if (posts.length === 0) return null;
  const place = posts[Math.min(Math.max(middle, 0), posts.length - 1)]?.placeName;

  return (
    <View style={style}>
      <View style={styles.wheel} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
        {width > 0 && (
          <Animated.ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            snapToInterval={wheel.spacing}
            decelerationRate="fast"
            scrollEventThrottle={16}
            onScroll={onScroll}
            ref={scrollRef}
            // iOS starts here; Android ignores contentOffset, so it's
            // scrolled into place once the posts are laid out
            contentOffset={{ x: start * SPACING, y: 0 }}
            onContentSizeChange={() => {
              if (placed.current) return;
              placed.current = true;
              scrollRef.current?.scrollTo({ x: start * SPACING, animated: false });
            }}
            // Room either side, so the first and last posts can reach the middle
            contentContainerStyle={{ paddingHorizontal: (width - wheel.spacing) / 2 }}
            // Each post is its own button, so VoiceOver steps through them
            accessibilityLabel="Posts in this trip">
            {posts.map((post, index) => (
              <WheelPost
                key={post.id}
                post={post}
                index={index}
                scrollX={scrollX}
                onPress={onPostPress ? () => onPostPress(post) : undefined}
              />
            ))}
          </Animated.ScrollView>
        )}
      </View>
      {place ? (
        <AppText variant="headline" numberOfLines={1} style={styles.place}>
          {place}
        </AppText>
      ) : null}
    </View>
  );
}

function WheelPost({
  post,
  index,
  scrollX,
  onPress,
}: {
  post: FeedWheelPost;
  index: number;
  scrollX: SharedValue<number>;
  onPress?: () => void;
}) {
  const animated = useAnimatedStyle(() => {
    // How many steps right of the middle this post is (negative is left)
    const steps = index - scrollX.value / SPACING;
    return {
      opacity: interpolate(steps, STEPS, OPACITY, Extrapolation.CLAMP),
      zIndex: Math.round(100 - Math.abs(steps) * 10),
      transform: [
        { translateX: interpolate(steps, STEPS, PULL_X, Extrapolation.CLAMP) },
        { translateY: interpolate(steps, STEPS, DROP_Y, Extrapolation.CLAMP) },
        { rotate: `${interpolate(steps, STEPS, ROTATE_DEG, Extrapolation.CLAMP)}deg` },
        { scale: interpolate(steps, STEPS, SCALE, Extrapolation.CLAMP) },
      ],
    };
  });

  return (
    <Animated.View style={[styles.slot, animated]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={post.placeName ? `Open post at ${post.placeName}` : 'Open post'}
        disabled={!onPress}
        onPress={onPress}
        style={styles.post}>
        <Media seed={post.id} url={post.photoUrl} style={StyleSheet.absoluteFill} />
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wheel: {
    height: wheel.height,
  },
  slot: {
    width: wheel.spacing,
    height: wheel.height,
    alignItems: 'center',
    paddingTop: Spacing.one,
    // The post is wider than its slot, so neighbours overlap like the frame
    overflow: 'visible',
  },
  post: {
    width: wheel.postWidth,
    height: wheel.postHeight,
    borderRadius: Radii.sm,
    overflow: 'hidden',
  },
  place: {
    textAlign: 'center',
    marginTop: Spacing.twelve,
  },
});

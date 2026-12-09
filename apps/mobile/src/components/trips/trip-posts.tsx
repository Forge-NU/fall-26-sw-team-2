import { useRef, useState, type ReactNode } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
} from 'react-native';
import type { PostResponse, StoryResponse } from 'shared-types';

import { Icon } from '@/components/icon';
import { PostDraftsBanner } from '@/components/posts/post-drafts-banner';
import { DayChipBar } from '@/components/trips/day-chip-bar';
import { DayPosts } from '@/components/trips/day-posts';
import { AppText } from '@/components/ui/app-text';
import { EmptyState } from '@/components/ui/empty-state';
import { Spacing, Theme } from '@/constants/theme';
import { TripPageTokens } from '@/constants/trip-page-tokens';
import { dayAnchor, dayAtOffset, readingLine } from '@/lib/trip-page';
import { useListEntrance } from '@/hooks/use-list-entrance';

const T = TripPageTokens;
// Scroll targets land this far down: under the stuck chip bar, with a little room
const LANDING_OFFSET = T.chipBar.height + Spacing.two;
// The day being read is the one whose heading is above this line
const READING_LINE = T.chipBar.height + Spacing.three;
// How long a chip tap's scroll keeps the scroll spy from moving the chips
const CHIP_SCROLL_MS = 600;
// After landing on a link, how long the page keeps the target in place while
// things above it (the people line, the drafts banner) finish loading
const SETTLE_MS = 1500;

type Layout = { y: number; parent: string | null };

type TripPostsProps = {
  /** The trip header, which scrolls away above the day chips */
  header: ReactNode;
  tripId: string;
  startDate: string;
  days: string[];
  posts: PostResponse[];
  stories: StoryResponse[];
  isOwner: boolean;
  /** A collaborator (not the owner), for the empty state's wording */
  isCollaborator: boolean;
  ownerName: string;
  /** Where the page opens (a `?post=` or `?day=` link, or today on an active trip), or null for the top */
  target: { day: string; anchor: string } | null;
  /** The day the chips start on */
  initialDay: string;
  /** The day being read changed; Add post starts on it */
  onDayChange: (day: string) => void;
  onAddPost: () => void;
  /** Room for the footer (or the home indicator) under the last day */
  bottomInset: number;
  refreshing: boolean;
  onRefresh: () => void;
};

/**
 * The Posts side of the trip page: one scroll of every day (TRIP-02). The day
 * chips stick under the nav bar, follow the day being read, and jump to a day
 * when tapped.
 */
export function TripPosts({
  header,
  tripId,
  startDate,
  days,
  posts,
  stories,
  isOwner,
  isCollaborator,
  ownerName,
  target,
  initialDay,
  onDayChange,
  onAddPost,
  bottomInset,
  refreshing,
  onRefresh,
}: TripPostsProps) {
  const scroll = useRef<ScrollViewInstance>(null);
  // Where each day, place heading and post is (see `AnchorLayout`)
  const anchors = useRef(new Map<string, Layout>());
  // The days list's top in the scroll content: its container, then the list in it
  const containerY = useRef<number | null>(null);
  const listY = useRef<number | null>(null);
  const chipBarY = useRef<number | null>(null);
  const [current, setCurrent] = useState(initialDay);
  const currentRef = useRef(initialDay);
  const [stuck, setStuck] = useState(false);
  const spyPausedUntil = useRef(0);
  const landedOnce = useRef(false);
  // Until when `land()` keeps the target in place: open-ended until the first
  // landing, then SETTLE_MS more. 0 once the user scrolls or picks a day.
  const settleUntil = useRef(target === null ? 0 : Infinity);

  // Nothing to scroll through, so no day chips either
  const nothingPosted = posts.length === 0 && stories.length === 0;
  // The page mounts with its posts already loaded
  const entrance = useListEntrance(true);

  const select = (day: string) => {
    if (day === currentRef.current) return;
    currentRef.current = day;
    setCurrent(day);
    onDayChange(day);
  };

  // An anchor's top in the scroll content, once it and everything above it is laid out
  const contentY = (key: string): number | null => {
    const anchor = anchors.current.get(key);
    if (!anchor || containerY.current === null || listY.current === null) return null;
    const base = containerY.current + listY.current;
    if (anchor.parent === null) return base + anchor.y;
    const parent = anchors.current.get(anchor.parent);
    return parent ? base + parent.y + anchor.y : null;
  };

  const scrollToAnchor = (key: string, animated: boolean): boolean => {
    const y = contentY(key);
    if (y === null) return false;
    spyPausedUntil.current = Date.now() + CHIP_SCROLL_MS;
    scroll.current?.scrollTo({ y: Math.max(0, y - LANDING_OFFSET), animated });
    return true;
  };

  // Lands on the link's post (or day) once it's laid out, and lands again
  // whenever something above it moves it while the page settles
  const land = () => {
    if (!target || Date.now() > settleUntil.current) return;
    if (!scrollToAnchor(target.anchor, false)) return;
    if (landedOnce.current) return;
    landedOnce.current = true;
    settleUntil.current = Date.now() + SETTLE_MS;
    select(target.day);
  };

  const stopSettling = () => {
    settleUntil.current = 0;
  };

  const onAnchorLayout = (key: string, y: number, parent: string | null) => {
    anchors.current.set(key, { y, parent });
    land();
  };

  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, layoutMeasurement, contentSize } = event.nativeEvent;
    const y = contentOffset.y;
    if (chipBarY.current !== null) setStuck(y >= chipBarY.current);
    if (Date.now() < spyPausedUntil.current) return;
    const tops = days.flatMap((day) => {
      const top = contentY(dayAnchor(day));
      return top === null ? [] : [{ day, y: top }];
    });
    const line = readingLine({
      y,
      viewportHeight: layoutMeasurement.height,
      contentHeight: contentSize.height,
      baseLine: READING_LINE,
    });
    const day = dayAtOffset(tops, line);
    if (day) select(day);
  };

  const onSelectDay = (day: string) => {
    stopSettling();
    select(day);
    scrollToAnchor(dayAnchor(day), true);
  };

  return (
    <ScrollView
      ref={scroll}
      style={styles.flex}
      contentContainerStyle={{ paddingBottom: bottomInset }}
      stickyHeaderIndices={nothingPosted ? [] : [1]}
      onScroll={onScroll}
      scrollEventThrottle={16}
      onScrollBeginDrag={() => {
        spyPausedUntil.current = 0;
        stopSettling();
      }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}>
      {header}
      {nothingPosted ? null : (
        <View
          onLayout={(event) => {
            chipBarY.current = event.nativeEvent.layout.y;
          }}>
          <DayChipBar days={days} current={current} stuck={stuck} onSelect={onSelectDay} />
        </View>
      )}
      <View
        style={styles.days}
        onLayout={(event) => {
          containerY.current = event.nativeEvent.layout.y;
          land();
        }}>
        {isOwner ? <PostDraftsBanner tripId={tripId} /> : null}
        {nothingPosted && isOwner ? (
          <AddFirstPostTile onPress={onAddPost} />
        ) : nothingPosted ? (
          <EmptyState
            icon="images-outline"
            title="No posts yet"
            description={
              isCollaborator
                ? `You're planning this trip with ${ownerName}. Their posts show here as they add them.`
                : 'Nothing has been posted to this trip yet.'
            }
            style={styles.empty}
          />
        ) : (
          <View
            onLayout={(event) => {
              listY.current = event.nativeEvent.layout.y;
              land();
            }}>
            <DayPosts
              tripId={tripId}
              startDate={startDate}
              days={days}
              posts={posts}
              stories={stories}
              onAnchorLayout={onAnchorLayout}
              entrance={entrance}
            />
          </View>
        )}
      </View>
    </ScrollView>
  );
}

// TRIP-03: the owner's trip with nothing on it yet
function AddFirstPostTile({ onPress }: { onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Add your first post"
      onPress={onPress}
      style={({ pressed }) => [styles.tile, pressed && styles.pressed]}>
      <View style={styles.plus}>
        <Icon name="plus" size={T.addTile.plusIconSize} color="white" />
      </View>
      <AppText variant="headline">Add your first post</AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  days: {
    paddingTop: T.days.paddingTop,
    paddingBottom: T.days.paddingBottom,
    paddingHorizontal: Spacing.three,
    gap: T.days.gap,
  },
  tile: {
    height: T.addTile.height,
    alignItems: 'center',
    justifyContent: 'center',
    gap: T.addTile.gap,
    borderRadius: T.addTile.borderRadius,
    borderWidth: 1,
    borderColor: T.addTile.borderColor,
    backgroundColor: T.addTile.background,
  },
  plus: {
    width: T.addTile.plusSize,
    height: T.addTile.plusSize,
    borderRadius: T.addTile.plusRadius,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Theme.colors.primary,
  },
  pressed: { opacity: 0.7 },
  empty: { alignSelf: 'center' },
});

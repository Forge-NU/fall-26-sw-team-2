import { LocationSave } from '@/components/saved/place-save-provider';
import { router } from 'expo-router';
import { Pressable, StyleSheet, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';
import type { LocationResponse, PostResponse, StoryResponse } from 'shared-types';

import { MediaCarousel, type Photo } from '@/components/content/media-carousel';
import { Icon } from '@/components/icon';
import { DayStories } from '@/components/trips/day-stories';
import { AppText } from '@/components/ui/app-text';
import { StarRating } from '@/components/ui/star-rating';
import { TripPageTokens } from '@/constants/trip-page-tokens';
import type { ListEntrance } from '@/hooks/use-list-entrance';
import { groupByPlace, postPlaceName } from '@/lib/post-location';
import { ratingLabel } from '@/lib/rating';
import { storiesOnDay } from '@/lib/stories';
import { dayAnchor, placeAnchor, postAnchor } from '@/lib/trip-page';
import { formatWeekdayDate, tripDayNumber } from '@/utils/local-date';

const T = TripPageTokens.day;

/**
 * Reports where a day, place heading or post is, by its `lib/trip-page` anchor
 * key. A day's `y` is from the top of the list; anything inside a day is from
 * the top of that day (`parent`).
 */
export type AnchorLayout = (key: string, y: number, parent: string | null) => void;

type DayPostsProps = {
  tripId: string;
  startDate: string;
  days: string[];
  /** In trip order: by day, then as they were added */
  posts: PostResponse[];
  stories: StoryResponse[];
  onAnchorLayout: AnchorLayout;
  /** The days rise in one after another the first time the page shows */
  entrance?: ListEntrance;
};

// Every day of the trip, one after another (TRIP-02). Back-to-back posts at the
// same place share one heading. Posts with no location (#143 POST-4) get none.
export function DayPosts({ tripId, startDate, days, posts, stories, onAnchorLayout, entrance }: DayPostsProps) {
  return (
    <View style={styles.days}>
      {days.map((day, index) => (
        <DaySection
          key={day}
          entering={entrance?.entering(index)}
          tripId={tripId}
          day={day}
          dayNumber={tripDayNumber(startDate, day)}
          posts={posts.filter((post) => post.visitedOn === day)}
          stories={storiesOnDay(stories, day)}
          onAnchorLayout={onAnchorLayout}
        />
      ))}
    </View>
  );
}

type DaySectionProps = {
  tripId: string;
  day: string;
  dayNumber: number;
  posts: PostResponse[];
  stories: StoryResponse[];
  onAnchorLayout: AnchorLayout;
  entering?: ReturnType<ListEntrance['entering']>;
};

// Its headings and posts are direct children, so each one's position is a
// single offset from the top of the day.
function DaySection({ tripId, day, dayNumber, posts, stories, onAnchorLayout, entering }: DaySectionProps) {
  const dayKey = dayAnchor(day);
  const report = (key: string) => (event: LayoutChangeEvent) =>
    onAnchorLayout(key, event.nativeEvent.layout.y, dayKey);
  const groups = groupByPlace(posts);

  return (
    // The entrance only moves it while it plays, never its layout, so the anchors stay put
    <Animated.View entering={entering} onLayout={(event) => onAnchorLayout(dayKey, event.nativeEvent.layout.y, null)}>
      <AppText variant="title" accessibilityRole="header">
        Day {dayNumber} · {formatWeekdayDate(day)}
      </AppText>

      {stories.length > 0 ? (
        <View style={styles.afterTitle}>
          <DayStories tripId={tripId} day={day} stories={stories} />
        </View>
      ) : null}

      {groups.length === 0 && stories.length === 0 ? (
        <AppText variant="subhead" color="textSecondary" style={styles.afterTitle}>
          Nothing on this day yet.
        </AppText>
      ) : null}

      {groups.flatMap((group, g) => {
        // A new place is set apart from the one before it
        const groupStart = g === 0 ? styles.afterTitle : styles.nextGroup;
        const placeKey = placeAnchor(day, g);
        return [
          group.name ? (
            <PlaceHeading key={placeKey} name={group.name} location={group.posts[0].location} onLayout={report(placeKey)} style={groupStart} />
          ) : null,
          ...group.posts.map((post, p) => (
            <TripPost
              key={post.id}
              post={post}
              onLayout={report(postAnchor(post.id))}
              style={p === 0 && !group.name ? groupStart : styles.inGroup}
            />
          )),
        ];
      })}
    </Animated.View>
  );
}

type PlaceHeadingProps = {
  name: string;
  location: LocationResponse | null;
  onLayout: (event: LayoutChangeEvent) => void;
  style: StyleProp<ViewStyle>;
};

function PlaceHeading({ name, location, onLayout, style }: PlaceHeadingProps) {
  return (
    <View onLayout={onLayout} style={[styles.place, style]} accessibilityRole="header">
      <Icon name="map-pin" size={T.pinSize} color="neutral500" />
      <AppText variant="headline" numberOfLines={1} style={styles.placeName}>
        {name}
      </AppText>
      {location && <LocationSave place={location} />}
    </View>
  );
}

type TripPostProps = {
  post: PostResponse;
  onLayout: (event: LayoutChangeEvent) => void;
  style: StyleProp<ViewStyle>;
};

// Photos (videos aren't shown here yet), the caption and the rating. Opens post
// detail; `from: 'trip'` lets its trip link come back here.
function TripPost({ post, onLayout, style }: TripPostProps) {
  const photos = post.media.filter((item): item is Photo => item.mediaType === 'image');
  const label =
    [postPlaceName(post), post.rating != null ? ratingLabel(post.rating) : null, post.caption]
      .filter(Boolean)
      .join('. ') || 'Post';

  const open = () => router.push({ pathname: '/posts/[id]', params: { id: post.id, from: 'trip' } });
  const hasText = Boolean(post.caption) || post.rating != null;

  // Tapping a photo opens the post too, but the button screen readers get is
  // the caption, so the carousel's own Previous and Next stay reachable.
  return (
    <View onLayout={onLayout} style={[styles.post, style]}>
      {/* A fixed height, so the page's scroll positions don't move as photos load */}
      {photos.length > 0 ? (
        <Pressable
          accessible={!hasText}
          accessibilityRole={hasText ? undefined : 'button'}
          accessibilityLabel={hasText ? undefined : label}
          onPress={open}
          style={styles.media}>
          <MediaCarousel items={photos} height={TripPageTokens.post.mediaHeight} />
        </Pressable>
      ) : null}
      {hasText ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={label}
          accessibilityHint="Opens the post"
          onPress={open}
          style={({ pressed }) => [styles.text, pressed && styles.pressed]}>
          {post.caption ? <AppText variant="body">{post.caption}</AppText> : null}
          {post.rating != null ? <StarRating value={post.rating} /> : null}
        </Pressable>
      ) : null}
      {/* Nothing above to show (videos only, no caption or rating): a row that still opens it */}
      {photos.length === 0 && !hasText ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={label}
          accessibilityHint="Opens the post"
          onPress={open}
          style={({ pressed }) => [styles.fallback, pressed && styles.pressed]}>
          <Icon name="play" size={T.pinSize} color="neutral500" />
          <AppText variant="body" color="textSecondary">
            {post.media.length > 0 ? 'Video' : 'Post'}
          </AppText>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  days: { gap: TripPageTokens.days.gap },
  afterTitle: { marginTop: T.gap },
  nextGroup: { marginTop: T.groupGap },
  inGroup: { marginTop: T.placeGap },
  place: {
    minHeight: T.placeHeadingHeight,
    flexDirection: 'row',
    alignItems: 'center',
    gap: T.placeHeadingGap,
  },
  placeName: { flexShrink: 1 },
  post: { gap: T.postGap },
  media: { height: TripPageTokens.post.mediaHeight },
  text: { gap: T.postGap },
  fallback: { flexDirection: 'row', alignItems: 'center', gap: T.placeHeadingGap },
  pressed: { opacity: 0.6 },
});

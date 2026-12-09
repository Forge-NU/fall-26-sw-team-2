import { LinearGradient } from 'expo-linear-gradient';
import { Pressable, StyleSheet, View } from 'react-native';
import type { FeedWheelPost, TripResponse } from 'shared-types';

import { Icon } from '@/components/icon';
import { AppText } from '@/components/ui/app-text';
import { Avatar } from '@/components/ui/avatar';
import { IconButton } from '@/components/ui/icon-button';
import { Media } from '@/components/ui/media';
import { AnimatedPressable, usePressScale } from '@/components/ui/press-scale';
import { tap } from '@/lib/haptics';
import { Skeleton } from '@/components/ui/skeleton';
import { AvatarTokens } from '@/constants/avatar-tokens';
import { ContentTokens } from '@/constants/content-tokens';
import { Colors, Radii, Spacing } from '@/constants/theme';
import { TripCardTokens } from '@/constants/trip-card-tokens';
import { displayName } from '@/lib/display-name';
import { toggleSave } from '@/lib/engagement';
import { prefetchTrip } from '@/lib/trip-cache';
import { formatAge } from '@/utils/format-age';
import { formatCount } from '@/utils/format-count';
import { formatShortDateRange } from '@/utils/local-date';

import { TripWheel } from './trip-wheel';

export type TripCardProps = {
  trip: TripResponse;
  /** Every like on the trip's posts, summed (the feed's likeCount). The heart is hidden without it. */
  likeCount?: number;
  /** The wheel (the feed's wheelPosts). No wheel without them. */
  wheelPosts?: readonly FeedWheelPost[];
  /** A tap on the big photo: opens the trip from the top */
  onPress?: () => void;
  /** A tap on a wheel post: opens the trip on that post's day, at that post */
  onPostPress?: (post: FeedWheelPost) => void;
  onUserPress?: () => void;
  onShare?: () => void;
  /**
   * compact: just the photo, the title, and "dates · owner" (frame "Trip card",
   * SAVED-01a). The counts, wheel and actions are the full card's.
   */
  variant?: 'full' | 'compact';
};

/**
 * The trip card (#27 FEED-2, "Trip card / Full" in the v2 wireframes): who
 * posted it and when, the big photo with the title and where and when, the
 * wheel of posts, then likes, save and share. The one TripCard: the feed,
 * Saved, search and the map use it, Saved in its compact variant.
 */
export function TripCard({
  trip,
  likeCount,
  wheelPosts,
  onPress,
  onPostPress,
  onUserPress,
  onShare,
  variant = 'full',
}: TripCardProps) {
  // Falls back to the username, so the compact card never ends in " · "
  const ownerName = displayName(trip.owner);
  // "Kyoto, Japan" → "Kyoto"
  const place = trip.destination.split(',')[0].trim();
  const heroSquish = usePressScale(Boolean(onPress));

  if (variant === 'compact') {
    return <CompactTripCard trip={trip} ownerName={ownerName} onPress={onPress} />;
  }

  return (
    <View style={styles.card}>
      <Pressable
        accessibilityRole={onUserPress ? 'button' : undefined}
        accessibilityLabel={onUserPress ? `Open ${ownerName}'s profile` : undefined}
        disabled={!onUserPress}
        onPress={onUserPress}
        style={styles.author}>
        <Avatar name={ownerName} uri={trip.owner.avatarUrl} size="row" />
        <View style={styles.nameRow}>
          <AppText variant="headline" numberOfLines={1} style={styles.name}>
            {ownerName}
          </AppText>
          {trip.publishedAt ? (
            <AppText variant="subhead" color="textSecondary">
              · {formatAge(trip.publishedAt)}
            </AppText>
          ) : null}
        </View>
      </Pressable>

      <AnimatedPressable
        accessibilityRole={onPress ? 'button' : undefined}
        accessibilityLabel={`${trip.title}, ${place}, ${formatShortDateRange(trip.startDate, trip.endDate)}`}
        disabled={!onPress}
        onPress={onPress && (() => { tap(); onPress(); })}
        onPressIn={() => {
          heroSquish.pressIn();
          // A head start on the trip page (DATA-1)
          if (onPress) prefetchTrip(trip.id);
        }}
        onPressOut={heroSquish.pressOut}
        style={[styles.hero, heroSquish.animatedStyle]}>
        <Media seed={trip.id} url={trip.coverImageUrl ?? undefined} iconSize={40} style={StyleSheet.absoluteFill} />
        <LinearGradient
          colors={[...TripCardTokens.heroScrim.colors]}
          locations={[...TripCardTokens.heroScrim.locations]}
          style={StyleSheet.absoluteFill}
        />
        <View style={styles.heroText}>
          <AppText variant="title" color="onAccent" numberOfLines={2}>
            {trip.title}
          </AppText>
          <AppText variant="label" color="onAccent" numberOfLines={1}>
            {place} · {formatShortDateRange(trip.startDate, trip.endDate)}
          </AppText>
        </View>
      </AnimatedPressable>

      {wheelPosts && wheelPosts.length > 0 ? (
        // Keyed on the posts, so a refetch that changes them starts the wheel
        // again on the new middle post
        <TripWheel
          key={wheelPosts.map((post) => post.id).join('|')}
          posts={wheelPosts}
          onPostPress={onPostPress}
          style={styles.wheel}
        />
      ) : null}

      <View style={styles.social}>
        <View style={styles.counts}>
          {likeCount !== undefined ? (
            <View
              accessible
              accessibilityLabel={`${likeCount} ${likeCount === 1 ? 'like' : 'likes'}`}
              style={styles.count}>
              <Icon name="heart" size={22} />
              <AppText variant="label">{formatCount(likeCount)}</AppText>
            </View>
          ) : null}
          <View style={styles.count}>
            <IconButton
              icon="bookmark"
              selectedIcon="bookmark-filled"
              selected={trip.savedByMe}
              iconSize={22}
              accessibilityLabel={trip.savedByMe ? 'Unsave trip' : 'Save trip'}
              onPress={() => toggleSave('trip', trip)}
              style={styles.countButton}
            />
            <AppText variant="label">{formatCount(trip.saveCount)}</AppText>
          </View>
        </View>
        {onShare ? <IconButton icon="send" iconSize={22} accessibilityLabel="Share trip" onPress={onShare} /> : null}
      </View>
    </View>
  );
}

/** Frame "Trip card": the photo, then the title and "Apr 3 – 9 · Maya Patel" */
function CompactTripCard({ trip, ownerName, onPress }: { trip: TripResponse; ownerName: string; onPress?: () => void }) {
  const { animatedStyle, pressIn, pressOut } = usePressScale(Boolean(onPress));
  const meta = `${formatShortDateRange(trip.startDate, trip.endDate)} · ${ownerName}`;
  return (
    <AnimatedPressable
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={`${trip.title}, ${meta}`}
      disabled={!onPress}
      onPress={onPress && (() => { tap(); onPress(); })}
      onPressIn={() => {
        pressIn();
        if (onPress) prefetchTrip(trip.id);
      }}
      onPressOut={pressOut}
      style={[styles.compact, animatedStyle]}>
      <Media seed={trip.id} url={trip.coverImageUrl ?? undefined} iconSize={40} style={styles.compactImage} />
      <View style={styles.compactBody}>
        <AppText variant="title" numberOfLines={1}>
          {trip.title}
        </AppText>
        <AppText variant="subhead" color="textSecondary" numberOfLines={1}>
          {meta}
        </AppText>
      </View>
    </AnimatedPressable>
  );
}

/** A grey card in TripCard's shape, while the feed loads. */
export function TripCardSkeleton() {
  const avatar = AvatarTokens.sizes.row.diameter;
  return (
    <View style={[styles.card, styles.skeleton]} accessibilityLabel="Loading trip">
      <View style={styles.author}>
        <Skeleton circle width={avatar} height={avatar} />
        <Skeleton width="45%" />
      </View>
      <Skeleton height={TripCardTokens.heroHeight} style={styles.skeletonHero} />
      <Skeleton width="40%" style={styles.skeletonPlace} />
      <View style={styles.social}>
        <Skeleton width="30%" />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  compact: {
    backgroundColor: Colors.light.card,
    borderRadius: Radii.lg,
    overflow: 'hidden',
  },
  compactImage: { height: TripCardTokens.compactImageHeight },
  compactBody: { gap: Spacing.one, padding: Spacing.three },
  card: {
    backgroundColor: Colors.light.card,
    borderRadius: Radii.lg,
    overflow: 'hidden',
    gap: Spacing.twelve,
    paddingTop: Spacing.twelve,
    paddingHorizontal: Spacing.twelve,
    paddingBottom: Spacing.one,
  },
  author: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  nameRow: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
  },
  name: {
    flexShrink: 1,
  },
  hero: {
    height: TripCardTokens.heroHeight,
    borderRadius: Radii.md,
    overflow: 'hidden',
    justifyContent: 'flex-end',
  },
  heroText: {
    padding: Spacing.twelve,
  },
  // The wheel runs past the card's padding to its edges, like the frame
  wheel: {
    marginHorizontal: -Spacing.twelve,
  },
  social: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  counts: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  count: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    minHeight: ContentTokens.actionSize,
  },
  skeleton: {
    paddingBottom: Spacing.twelve,
  },
  skeletonHero: {
    borderRadius: Radii.md,
  },
  skeletonPlace: {
    alignSelf: 'center',
  },
  // The icon sits flush left like the frame; the 44pt tap target stays
  countButton: {
    marginHorizontal: -Spacing.two,
  },
});

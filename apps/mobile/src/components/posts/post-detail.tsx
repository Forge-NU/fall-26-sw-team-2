import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import type { PostResponse } from 'shared-types';

import { postStats } from '@/components/content/engagement-stats';
import { MediaCarousel, type Photo } from '@/components/content/media-carousel';
import { StatRow } from '@/components/content/stat-row';
import { UserRow } from '@/components/content/user-row';
import { Icon } from '@/components/icon';
import { AppText } from '@/components/ui/app-text';
import { StarRating } from '@/components/ui/star-rating';
import { ContentTokens } from '@/constants/content-tokens';
import { Spacing, Theme } from '@/constants/theme';
import { useTrip } from '@/hooks/use-trips';
import { formatDate } from '@/utils/local-date';

export type PostDetailProps = {
  post: PostResponse;
  /** Opens the comments sheet */
  onCommentPress: () => void;
  /** Opened from this post's trip page, so the trip link goes back instead of stacking another */
  fromTrip?: boolean;
};

/**
 * Everything about one post on post detail (#43 POST-3, frames POST-01 and
 * POST-02): author, photos, likes, comments and saves, the place with the
 * author's rating, the caption and a link to the trip. Comments open in a
 * sheet over it.
 */
export function PostDetail({ post, onCommentPress, fromTrip = false }: PostDetailProps) {
  const photos = post.media.filter((item): item is Photo => item.mediaType === 'image');
  const placeName = post.location?.name ?? post.customLocationName;
  // The trip page's query, so going there next is instant
  const trip = useTrip(post.tripId);

  const openTrip = () =>
    // Pushes the trip page when there's nothing to go back to, e.g. a deep link
    fromTrip && router.canGoBack()
      ? router.back()
      : router.push({ pathname: '/trips/[id]', params: { id: post.tripId } });

  return (
    <View style={styles.post}>
      {/* Not tappable yet, same as the trip page: profiles live inside the Profile tab */}
      <UserRow user={post.author} subtitle={formatDate(post.visitedOn)} subtitleIcon="calendar" />

      <MediaCarousel items={photos} />

      {/* Share comes back once posts have a link to share */}
      <StatRow
        items={postStats(post, {
          onCommentsPress: onCommentPress,
          onLikesPress: () => router.push({ pathname: '/posts/[id]/likes', params: { id: post.id } }),
        })}
      />

      {placeName ? (
        <View style={styles.place}>
          <Icon name="map-pin" size={Spacing.three} color="neutral500" />
          <AppText variant="subhead" style={styles.placeName}>
            {placeName}
          </AppText>
          {/* The Place save + after the name comes with the Save a place sheet (#139 PLACE-2) */}
          {post.rating != null ? (
            <StarRating value={post.rating} size="medium" style={styles.rating} />
          ) : null}
        </View>
      ) : null}

      {post.caption ? <AppText>{post.caption}</AppText> : null}

      <View style={styles.footer}>
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={trip.data ? `Open trip, ${trip.data.title}` : 'View trip'}
          onPress={openTrip}
          style={({ pressed }) => [styles.tripLink, pressed && styles.pressed]}>
          <AppText color="textAccent" numberOfLines={1} style={styles.tripName}>
            {trip.data?.title ?? 'View trip'}
          </AppText>
          <Icon name="chevron-right" color="neutral500" />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  post: { gap: Spacing.three, paddingBottom: Spacing.four },
  place: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.one },
  placeName: { flexShrink: 1 },
  rating: { marginLeft: Spacing.one },
  footer: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Theme.colors.border,
    paddingTop: Spacing.twelve,
  },
  tripLink: {
    alignSelf: 'flex-start',
    maxWidth: '100%',
    minHeight: ContentTokens.actionSize,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
  },
  tripName: { flexShrink: 1 },
  pressed: { opacity: ContentTokens.pressedOpacity },
});

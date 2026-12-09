import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import type { PostResponse } from 'shared-types';

import { postStats } from '@/components/content/engagement-stats';
import { MediaCarousel, type Photo } from '@/components/content/media-carousel';
import { ShareAction } from '@/components/content/share-action';
import { StatRow } from '@/components/content/stat-row';
import { UserRow } from '@/components/content/user-row';
import { Icon } from '@/components/icon';
import { LocationSave } from '@/components/saved/place-save-provider';
import { AppText } from '@/components/ui/app-text';
import { IconButton } from '@/components/ui/icon-button';
import { StarRating } from '@/components/ui/star-rating';
import { ContentTokens } from '@/constants/content-tokens';
import { Spacing, Theme } from '@/constants/theme';
import { useOpenProfile } from '@/hooks/use-open-profile';
import { useSafetyMenu } from '@/hooks/use-safety-menu';
import { useCurrentUser } from '@/lib/current-user';
import { GoogleMapsCredit } from '@/components/location/place-attribution';
import { useTrip } from '@/hooks/use-trips';
import { sharePost } from '@/lib/share-post';
import { formatDate } from '@/utils/local-date';

// Likes and comments sit on the left of the actions row, saves on the right by share (POST-01)
const LEFT_STATS = new Set(['likes', 'comments']);

// The space between a 24pt icon and the edge of its 44pt button
const ICON_INSET = (ContentTokens.actionSize - Spacing.four) / 2;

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
  const openProfile = useOpenProfile();
  const currentUser = useCurrentUser();
  const openSafetyMenu = useSafetyMenu();
  const isOwn = post.author.id === currentUser.id;

  const stats = postStats(post, {
    onCommentsPress: onCommentPress,
    onLikesPress: () => router.push({ pathname: '/posts/[id]/likes', params: { id: post.id } }),
  });
  const left = stats.filter((stat) => LEFT_STATS.has(stat.key));
  const right = stats.filter((stat) => !LEFT_STATS.has(stat.key));
  // Like the trip page: a link into a draft opens "not found" for anyone else,
  // so only posts on published trips share
  const canShare = trip.data?.status === 'published';
  // Only an icon button reaches past the gutter; a count ends the row at it
  const endsWithIcon = canShare || !isOwn;

  const openTrip = () =>
    // Pushes the trip page, open at this post, when there's nothing to go back
    // to, e.g. a deep link (#164)
    fromTrip && router.canGoBack()
      ? router.back()
      : router.push({ pathname: '/trips/[id]', params: { id: post.tripId, post: post.id } });

  return (
    <View style={styles.post}>
      <UserRow
        user={post.author}
        subtitle={formatDate(post.visitedOn)}
        subtitleIcon="calendar"
        onPress={() => openProfile(post.author.id)}
      />

      <MediaCarousel items={photos} />

      <View style={styles.actions}>
        <View style={styles.side}>
          <StatRow items={left} />
        </View>
        <View style={[styles.side, styles.end, endsWithIcon && styles.endIcon]}>
          <StatRow items={right} />
          {canShare ? <ShareAction label="Share post" onPress={() => sharePost(post)} /> : null}
          {isOwn ? null : (
            <IconButton
              icon="ellipsis"
              accessibilityLabel="More options"
              color="neutral500"
              onPress={() =>
                openSafetyMenu({
                  type: 'post',
                  id: post.id,
                  owner: { id: post.author.id, username: post.author.username },
                })
              }
            />
          )}
        </View>
      </View>

      {placeName ? (
        <View style={styles.place}>
          <Icon name="map-pin" size={Spacing.three} color="neutral500" />
          {/* Place line (77:257): the name in Label */}
          <AppText variant="label" style={styles.placeName}>
            {placeName}
          </AppText>
          {post.location && <LocationSave place={post.location} />}
          {post.rating != null ? (
            <StarRating value={post.rating} size="medium" style={styles.rating} />
          ) : null}
        </View>
      ) : null}
      {/* Google's credit for its place name, under the place line (LOC-8) */}
      {post.location?.provider === 'google' ? <GoogleMapsCredit style={styles.placeCredit} /> : null}

      {post.caption ? <AppText>{post.caption}</AppText> : null}

      <View style={styles.footer}>
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={trip.data ? `Open trip, ${trip.data.title}` : 'View trip'}
          onPress={openTrip}
          style={({ pressed }) => [styles.tripLink, pressed && styles.pressed]}>
          {/* Trip link: Headline in text/accent, with an 18 point chevron */}
          <AppText variant="headline" color="textAccent" numberOfLines={1} style={styles.tripName}>
            {trip.data?.title ?? 'View trip'}
          </AppText>
          <Icon name="chevron-right" size={TRIP_CHEVRON} color="coral600" />
        </Pressable>
      </View>
    </View>
  );
}

const TRIP_CHEVRON = 18;

const styles = StyleSheet.create({
  post: { gap: Spacing.three, paddingBottom: Spacing.four },
  actions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two },
  // Each side reaches past its buttons' 44pt targets so the heart and share
  // icons sit flush with the gutters, like the frame (and PostCard)
  side: { flexDirection: 'row', alignItems: 'center', marginLeft: -ICON_INSET },
  end: { justifyContent: 'flex-end', gap: Spacing.twelve, marginLeft: 0 },
  endIcon: { marginRight: -ICON_INSET },
  place: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.one },
  placeName: { flexShrink: 1 },
  placeCredit: { marginTop: -Spacing.one },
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

import { router, useLocalSearchParams } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';

import { getErrorMessage } from '@/api/client';
import { Icon } from '@/components/icon';
import { leaveTrip, tripScreenError } from '@/components/trips/trip-error-state';
import { AppText } from '@/components/ui/app-text';
import { Button } from '@/components/ui/button';
import { Media } from '@/components/ui/media';
import { Message } from '@/components/ui/message';
import { Screen } from '@/components/ui/screen';
import { ScreenHeader } from '@/components/ui/screen-header';
import { useToast } from '@/components/ui/toast-provider';
import { Theme } from '@/constants/theme';
import { TripPageTokens } from '@/constants/trip-page-tokens';
import { usePublishTrip, useTrip, useTripPosts } from '@/hooks/use-trips';
import { success } from '@/lib/haptics';
import { countPlaces } from '@/lib/post-location';
import { TRIP_ERROR_FALLBACKS } from '@/lib/trips';
import { tripDayCount } from '@/utils/local-date';

const T = TripPageTokens.publish;
const PREVIEW_ROWS = 2;
const PREVIEW_PER_ROW = 4;

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

// TRIP-10. What's about to go public: the days, posts and places, and the first
// photos as the feed will show them. Publishing can't be undone, and the API
// turns down a trip with no posts.
export default function PublishTripScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const trip = useTrip(id);
  const posts = useTripPosts(id);
  const publish = usePublishTrip(id);
  const { showToast } = useToast();

  // Screen shows the loading and error states, so this only builds the page
  let body = null;
  if (trip.data && posts.data) {
    const days = tripDayCount(trip.data.startDate, trip.data.endDate);
    const postCount = posts.data.length;
    const places = countPlaces(posts.data);
    const photos = posts.data
      .flatMap((post) => post.media)
      .filter((item) => item.mediaType === 'image')
      .slice(0, PREVIEW_ROWS * PREVIEW_PER_ROW);
    const published = trip.data.status === 'published';

    body = (
      <>
        <ScrollView style={styles.flex} contentContainerStyle={styles.content}>
          <View style={styles.summary}>
            <AppText variant="title" style={styles.center}>
              {trip.data.title}
            </AppText>
            <AppText variant="subhead" color="textSecondary" style={styles.center}>
              {plural(days, 'day', 'days')} · {plural(postCount, 'post', 'posts')} · {plural(places, 'place', 'places')}
            </AppText>
          </View>

          <View style={styles.preview}>
            <AppText variant="footnote" color="textSecondary">
              Feed preview
            </AppText>
            {Array.from({ length: PREVIEW_ROWS }, (_, row) => (
              <View key={row} style={styles.row}>
                {Array.from({ length: PREVIEW_PER_ROW }, (_, col) => {
                  const photo = photos[row * PREVIEW_PER_ROW + col];
                  return photo ? (
                    <Media key={photo.id} seed={photo.id} url={photo.url} style={styles.tile} />
                  ) : (
                    <View key={`empty-${col}`} style={[styles.tile, styles.tileEmpty]} />
                  );
                })}
              </View>
            ))}
          </View>

          <View style={styles.notice}>
            <Icon name="globe" size={T.noticeIconSize} color="coral500" />
            <AppText variant="subhead" style={styles.noticeText}>
              Once it&apos;s published, everyone can see this trip and all its posts: in feeds, on your profile, on
              the map and in search. You can keep editing and adding posts, but you can&apos;t unpublish it.
            </AppText>
          </View>

          {postCount === 0 ? <Message type="error" text="Add at least one post before publishing." /> : null}
          {publish.error ? (
            <Message
              type="error"
              text={getErrorMessage(publish.error, {
                ...TRIP_ERROR_FALLBACKS,
                other: "Couldn't publish the trip. Try again.",
              })}
            />
          ) : null}
        </ScrollView>

        <View style={styles.bottomBar}>
          <Button
            title={published ? 'Already published' : 'Publish trip'}
            variant="primary"
            disabled={published || postCount === 0}
            loading={publish.isPending}
            onPress={() =>
              publish.mutate(undefined, {
                onSuccess: () => {
                  success();
                  showToast({ message: 'Trip published', variant: 'success' });
                  router.back();
                },
              })
            }
          />
        </View>
      </>
    );
  }

  return (
    <Screen
      loading={trip.isPending || posts.isPending}
      {...tripScreenError(trip.data && posts.data ? null : (trip.error ?? posts.error))}
      onRetry={() => {
        void trip.refetch();
        void posts.refetch();
      }}
      header={<ScreenHeader title="Publish trip" left={{ icon: 'chevron-left', label: 'Back', onPress: leaveTrip }} />}>
      {body}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { gap: T.gap, paddingTop: T.gap, paddingBottom: T.gap },
  center: { textAlign: 'center' },
  summary: { gap: T.summaryGap },
  preview: { gap: T.previewGap },
  row: { flexDirection: 'row', gap: T.tileGap },
  tile: { flex: 1, height: T.tileHeight, borderRadius: T.tileRadius },
  tileEmpty: { backgroundColor: Theme.colors.backgroundElement },
  notice: {
    flexDirection: 'row',
    gap: T.noticeGap,
    padding: T.noticePadding,
    borderRadius: T.noticeRadius,
    backgroundColor: Theme.colors.card,
  },
  noticeText: { flex: 1 },
  bottomBar: { paddingTop: T.barPaddingTop },
});

import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { memo, useCallback, useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import type { FeedItem, FeedWheelPost } from 'shared-types';

import { queryKeys } from '@/api/query-keys';
import { ListFooter } from '@/components/content/list-states';
import { TripCard, TripCardSkeleton } from '@/components/content/trip-card';
import { StoriesRow } from '@/components/feed/stories-row';
import { EmptyState } from '@/components/ui/empty-state';
import { LoadError } from '@/components/ui/load-error';
import { Screen } from '@/components/ui/screen';
import { YujiHeader } from '@/components/yuji-header';
import { BottomTabInset, Spacing } from '@/constants/theme';
import { useFeed } from '@/hooks/use-feed';
import { useCurrentUser } from '@/lib/current-user';
import { shareTrip } from '@/lib/share-trip';

/**
 * The home feed (#27 FEED-2): published trips from people you follow, newest
 * first, under the stories bar (#25). Friends is the only feed in the MVP, so
 * there's no tab row (FEED-02 in the v2 wireframes). Local and FYP come back
 * post-MVP (#118); useFeed already takes the feed type. The tab keeps its
 * screen and cached pages when you leave it, so coming back keeps your place.
 */
export default function FeedScreen() {
  const feed = useFeed('friends');
  const queryClient = useQueryClient();
  // Only a pull shows the spinner: the feed also refetches in the background,
  // e.g. after a follow (useFollow), and that shouldn't look like a pull
  const [pulling, setPulling] = useState(false);
  const refresh = async () => {
    setPulling(true);
    try {
      // The cards and the stories bar above them
      await Promise.all([feed.refetch(), queryClient.refetchQueries({ queryKey: queryKeys.storiesFeed })]);
    } finally {
      setPulling(false);
    }
  };
  const renderItem = useCallback(({ item }: { item: FeedItem }) => <FeedCard item={item} />, []);

  return (
    <Screen edges={['top']} gutters={false} header={<YujiHeader />}>
      <FlatList
        data={feed.items}
        keyExtractor={(item) => item.trip.id}
        renderItem={renderItem}
        ListHeaderComponent={<StoriesRow />}
        ListHeaderComponentStyle={styles.header}
        ListEmptyComponent={
          feed.isPending ? (
            <View style={[styles.gutter, styles.skeletons]}>
              <TripCardSkeleton />
              <TripCardSkeleton />
            </View>
          ) : feed.isError ? (
            <LoadError what="your feed" onRetry={() => void feed.refetch()} style={styles.empty} />
          ) : (
            <EmptyState
              icon="people-outline"
              title="Follow some travelers"
              description="When people you follow share trips, they show up here."
              action={{ title: 'Find people', onPress: () => router.navigate('/maps') }}
              style={styles.empty}
            />
          )
        }
        ListFooterComponent={<ListFooter list={feed} />}
        ItemSeparatorComponent={Separator}
        onEndReached={feed.loadMore}
        onEndReachedThreshold={0.5}
        refreshing={pulling}
        onRefresh={() => void refresh()}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
      />
    </Screen>
  );
}

function Separator() {
  return <View style={styles.separator} />;
}

// Memoized so loading another page doesn't re-render the cards already shown
const FeedCard = memo(function FeedCard({ item }: { item: FeedItem }) {
  const { trip, likeCount, wheelPosts } = item;
  const currentUser = useCurrentUser();
  // The photo opens the trip at the top. A wheel post opens it on that post's
  // day (the trip page's `day`), and at the post itself once #164 adds `post`.
  const openTrip = (post?: FeedWheelPost) =>
    router.push({
      pathname: '/trips/[id]',
      params: post ? { id: trip.id, day: post.visitedOn, post: post.id } : { id: trip.id },
    });
  const openOwner = () => {
    if (trip.owner.id === currentUser.id) router.navigate('/profile');
    else router.push({ pathname: '/users/[id]', params: { id: trip.owner.id } });
  };

  return (
    <View style={styles.gutter}>
      <TripCard
        trip={trip}
        likeCount={likeCount}
        wheelPosts={wheelPosts}
        onPress={() => openTrip()}
        onPostPress={openTrip}
        onUserPress={openOwner}
        onShare={() => shareTrip(trip)}
      />
    </View>
  );
});

const styles = StyleSheet.create({
  header: {
    marginBottom: Spacing.three,
  },
  content: {
    flexGrow: 1,
    paddingTop: Spacing.two + Spacing.one,
    paddingBottom: BottomTabInset + Spacing.four,
  },
  gutter: {
    paddingHorizontal: Spacing.three,
  },
  separator: {
    height: Spacing.three,
  },
  skeletons: {
    gap: Spacing.three,
  },
  empty: {
    alignSelf: 'center',
    marginTop: Spacing.five,
  },
});

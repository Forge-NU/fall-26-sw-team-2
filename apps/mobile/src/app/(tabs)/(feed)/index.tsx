import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { memo, useCallback, useState } from 'react';
import { FlatList, Platform, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { FeedItem, FeedWheelPost } from 'shared-types';

import { queryKeys } from '@/api/query-keys';
import { ListFooter } from '@/components/content/list-states';
import { TripCard, TripCardSkeleton } from '@/components/content/trip-card';
import { StoriesRow } from '@/components/feed/stories-row';
import { EntranceItem } from '@/components/ui/entrance-item';
import { EmptyState } from '@/components/ui/empty-state';
import { LoadError } from '@/components/ui/load-error';
import { YUJI_HEADER_HEIGHT, YujiHeader } from '@/components/yuji-header';
import { Spacing, Theme } from '@/constants/theme';
import { useFeed } from '@/hooks/use-feed';
import { useListEntrance } from '@/hooks/use-list-entrance';
import { useOpenProfile } from '@/hooks/use-open-profile';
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
  const insets = useSafeAreaInsets();
  const [scrolled, setScrolled] = useState(false);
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
  // The first cards rise in once, the first time the feed shows
  const entrance = useListEntrance(!feed.isPending);
  const renderItem = useCallback(
    ({ item, index }: { item: FeedItem; index: number }) => (
      <EntranceItem entrance={entrance} index={index}>
        <FeedCard item={item} />
      </EntranceItem>
    ),
    [entrance],
  );

  // The page runs under the status bar and the header floats over it, so
  // cards scroll behind the frosted header (FEED-01b). On iOS the list's
  // automatic insets add the status bar on top (and the tab bar below), so it
  // rests at -insets.top; elsewhere the content pads for it instead.
  const autoTop = Platform.OS === 'ios' ? insets.top : 0;
  return (
    <View style={styles.screen}>
      <FlatList
        data={feed.items}
        keyExtractor={(item) => item.trip.id}
        renderItem={renderItem}
        ListHeaderComponent={<StoriesRow />}
        ListHeaderComponentStyle={styles.listHeader}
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
        // Below the floating header
        progressViewOffset={YUJI_HEADER_HEIGHT}
        contentInsetAdjustmentBehavior="automatic"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.content, { paddingTop: insets.top - autoTop + YUJI_HEADER_HEIGHT + Spacing.two }]}
        scrollIndicatorInsets={{ top: YUJI_HEADER_HEIGHT }}
        onScroll={(e) => setScrolled(e.nativeEvent.contentOffset.y + autoTop > 0)}
        scrollEventThrottle={16}
      />
      <View style={styles.header}>
        <YujiHeader scrolled={scrolled} topInset={insets.top} />
      </View>
    </View>
  );
}

function Separator() {
  return <View style={styles.separator} />;
}

// Memoized so loading another page doesn't re-render the cards already shown
const FeedCard = memo(function FeedCard({ item }: { item: FeedItem }) {
  const { trip, likeCount, wheelPosts } = item;
  const openProfile = useOpenProfile();
  // The photo opens the trip at the top. A wheel post opens it on that post's
  // day (the trip page's `day`), and at the post itself once #164 adds `post`.
  const openTrip = (post?: FeedWheelPost) =>
    router.push({
      pathname: '/trips/[id]',
      params: post ? { id: trip.id, day: post.visitedOn, post: post.id } : { id: trip.id },
    });

  return (
    <View style={styles.gutter}>
      <TripCard
        trip={trip}
        likeCount={likeCount}
        wheelPosts={wheelPosts}
        onPress={() => openTrip()}
        onPostPress={openTrip}
        onUserPress={() => openProfile(trip.owner.id)}
        onShare={() => shareTrip(trip)}
      />
    </View>
  );
});

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Theme.colors.background },
  header: { position: 'absolute', top: 0, left: 0, right: 0 },
  listHeader: {
    marginBottom: Spacing.three,
  },
  content: {
    flexGrow: 1,
    paddingBottom: Spacing.four,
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

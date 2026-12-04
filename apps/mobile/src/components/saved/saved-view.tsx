import { useQueryClient } from '@tanstack/react-query';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import type { PostResponse, TripResponse } from 'shared-types';

import { listSavedPosts, listSavedTrips } from '@/api/engagement';
import { postStats } from '@/components/content/engagement-stats';
import { ListEmpty, ListFooter } from '@/components/content/list-states';
import { PostCard } from '@/components/content/post-card';
import { TripCard } from '@/components/content/trip-card';
import { SavedPlacesList } from '@/components/saved/saved-places-list';
import { AppText } from '@/components/ui/app-text';
import { Screen } from '@/components/ui/screen';
import { TabBar } from '@/components/ui/tab-bar';
import { YujiHeader } from '@/components/yuji-header';
import { Spacing } from '@/constants/theme';
import { useInfiniteList } from '@/hooks/use-infinite-list';
import { useOpenProfile } from '@/hooks/use-open-profile';
import { engagementKeys, uniqueById, type SaveTarget } from '@/lib/engagement-cache';
import { sharePost } from '@/lib/share-post';

// Personal saved places use PLACE-1; Trips and Posts keep their existing lists.
type SavedTab = SaveTarget | 'place';

const SavedTabs: { key: SavedTab; label: string }[] = [
  { key: 'trip', label: 'Trips' },
  { key: 'post', label: 'Posts' },
  { key: 'place', label: 'Places' },
];

/** Your saved trips, posts and places. Only you can see them: the API has no route to anyone else's. */
export function SavedView() {
  const [activeTab, setActiveTab] = useState<SavedTab>('trip');

  return (
    <Screen
      edges={['top']}
      gutters={false}
      header={
        <View>
          <YujiHeader />
          <View style={styles.gutter}>
            <TabBar items={SavedTabs} value={activeTab} onChange={setActiveTab} />
          </View>
        </View>
      }>
      {activeTab === 'trip' && <SavedTrips />}
      {activeTab === 'post' && <SavedPosts />}
      {activeTab === 'place' && (
        <SavedPlacesList header={<Intro />} contentContainerStyle={styles.content} />
      )}
    </Screen>
  );
}

/**
 * Unsaving marks the list stale without refetching, so the item stays put
 * while you're looking at it. Coming back to the tab drops it.
 */
function useRefetchOnFocus(target: SaveTarget) {
  const queryClient = useQueryClient();
  useFocusEffect(
    useCallback(() => {
      void queryClient.refetchQueries({
        queryKey: engagementKeys.savedList(target),
        stale: true,
        // The first load is already on its way
        predicate: (query) => query.state.status === 'success',
      });
    }, [queryClient, target]),
  );
}

function SavedTrips() {
  const trips = useInfiniteList<TripResponse>({
    queryKey: engagementKeys.savedList('trip'),
    fetchPage: listSavedTrips,
  });
  useRefetchOnFocus('trip');

  return (
    <FlatList
      // Native tabs: clears the tab bar and lets content scroll behind it
      contentInsetAdjustmentBehavior="automatic"
      data={uniqueById(trips.items)}
      keyExtractor={(trip) => trip.id}
      renderItem={({ item }) => (
        <TripCard
          trip={item}
          variant="compact"
          onPress={() => router.push({ pathname: '/trips/[id]', params: { id: item.id } })}
        />
      )}
      ListEmptyComponent={
        <ListEmpty
          list={trips}
          cards
          badge
          icon="bookmark-outline"
          title="No saved trips yet"
          description="Tap the bookmark on a trip to keep it here."
          errorWhat="your saved trips"
        />
      }
      ListFooterComponent={<ListFooter list={trips} />}
      onEndReached={trips.loadMore}
      onEndReachedThreshold={0.5}
      refreshing={trips.isRefetching && !trips.isFetchingNextPage}
      onRefresh={() => void trips.refetch()}
      contentContainerStyle={styles.content}
    />
  );
}

function SavedPosts() {
  const openProfile = useOpenProfile();
  const posts = useInfiniteList<PostResponse>({
    queryKey: engagementKeys.savedList('post'),
    fetchPage: listSavedPosts,
  });
  useRefetchOnFocus('post');

  return (
    <FlatList
      // Native tabs: clears the tab bar and lets content scroll behind it
      contentInsetAdjustmentBehavior="automatic"
      data={uniqueById(posts.items)}
      keyExtractor={(post) => post.id}
      renderItem={({ item }) => (
        <PostCard
          post={item}
          stats={postStats(item, { onCommentsPress: () => openPost(item.id) })}
          onPress={() => openPost(item.id)}
          onUserPress={() => openProfile(item.author.id)}
          onShare={() => sharePost(item)}
        />
      )}
      ListEmptyComponent={
        <ListEmpty
          list={posts}
          cards
          badge
          icon="bookmark-outline"
          title="No saved posts yet"
          description="Tap the bookmark on a post to keep it here."
          errorWhat="your saved posts"
        />
      }
      ListFooterComponent={<ListFooter list={posts} />}
      onEndReached={posts.loadMore}
      onEndReachedThreshold={0.5}
      refreshing={posts.isRefetching && !posts.isFetchingNextPage}
      onRefresh={() => void posts.refetch()}
      contentContainerStyle={[styles.content, styles.posts]}
    />
  );
}

// Comments live under the post on post detail
const openPost = (id: string) => router.push({ pathname: '/posts/[id]', params: { id } });

function Intro() {
  return (
    <AppText variant="caption" color="placeholderGray">
      Only you can see what you&apos;ve saved.
    </AppText>
  );
}

const styles = StyleSheet.create({
  gutter: {
    paddingHorizontal: Spacing.three,
  },
  content: {
    flexGrow: 1,
    gap: Spacing.three,
    paddingHorizontal: Spacing.three,
    paddingBottom: Spacing.four,
  },
  // Posts sit further apart than cards, with no divider (SAVED-02)
  posts: { gap: Spacing.five },
});

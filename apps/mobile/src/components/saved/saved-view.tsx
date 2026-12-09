import { useQueryClient } from '@tanstack/react-query';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, SectionList, StyleSheet, View } from 'react-native';
import type { PlanningTripResponse, PostResponse, TripResponse } from 'shared-types';

import { listPlanningTrips } from '@/api/collaboration';
import { listSavedPosts, listSavedTrips } from '@/api/engagement';
import { queryKeys } from '@/api/query-keys';
import { postStats } from '@/components/content/engagement-stats';
import { ListEmpty, ListFooter } from '@/components/content/list-states';
import { PostCard } from '@/components/content/post-card';
import { TripCard } from '@/components/content/trip-card';
import { PlanningTripRow } from '@/components/saved/planning-trip-row';
import { SavedPlacesList } from '@/components/saved/saved-places-list';
import { AppText } from '@/components/ui/app-text';
import { EntranceItem } from '@/components/ui/entrance-item';
import { Screen } from '@/components/ui/screen';
import { TabBar } from '@/components/ui/tab-bar';
import { YujiHeader } from '@/components/yuji-header';
import { Spacing } from '@/constants/theme';
import { useInfiniteList } from '@/hooks/use-infinite-list';
import { useListEntrance } from '@/hooks/use-list-entrance';
import { useOpenProfile } from '@/hooks/use-open-profile';
import { useCurrentUser } from '@/lib/current-user';
import { engagementKeys, uniqueById, type SaveTarget } from '@/lib/engagement-cache';
import { sharePost } from '@/lib/share-post';
import { usePullRefresh } from '@/hooks/use-pull-refresh';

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
  // The Trips list rises in on the first open only, not when you come back to it from Posts or Places
  const [switched, setSwitched] = useState(false);

  return (
    <Screen
      edges={['top']}
      gutters={false}
      header={
        <View>
          <YujiHeader />
          <View style={styles.gutter}>
            <TabBar
              items={SavedTabs}
              value={activeTab}
              onChange={(tab) => {
                setActiveTab(tab);
                setSwitched(true);
              }}
            />
          </View>
        </View>
      }>
      {activeTab === 'trip' && <SavedTrips firstOpen={!switched} />}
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

type TripRow = { kind: 'planning'; trip: PlanningTripResponse } | { kind: 'saved'; trip: TripResponse };
type TripSection = { key: 'planning' | 'saved'; title: string | null; data: TripRow[] };

/**
 * Planning (SHARE-10): trips you own or joined, which open on their Bucket.
 * Then the trips you saved. The headings only show when there's a Planning
 * list, so with none the tab is just your saved trips.
 */
function SavedTrips({ firstOpen }: { firstOpen: boolean }) {
  const user = useCurrentUser();
  const queryClient = useQueryClient();
  const planning = useInfiniteList<PlanningTripResponse>({
    queryKey: queryKeys.planningTrips,
    fetchPage: listPlanningTrips,
  });
  const trips = useInfiniteList<TripResponse>({
    queryKey: engagementKeys.savedList('trip'),
    fetchPage: listSavedTrips,
  });
  useRefetchOnFocus('trip');
  // A trip you joined or left, or a place added from the Save sheet, since the last visit
  useFocusEffect(
    useCallback(() => {
      void queryClient.refetchQueries({
        queryKey: queryKeys.planningTrips,
        exact: true,
        stale: true,
        predicate: (query) => query.state.status === 'success',
      });
    }, [queryClient]),
  );
  // Not the queries' isRefetching: a background refresh shouldn't pull the control open
  const [refreshing, setRefreshing] = useState(false);

  const planningTrips = uniqueById(planning.items);
  const entrance = useListEntrance(firstOpen && !planning.isPending && !trips.isPending);

  const showPlanning = planningTrips.length > 0 || planning.isError;
  const sections: TripSection[] = [
    ...(showPlanning
      ? [
          {
            key: 'planning' as const,
            title: 'Planning',
            data: planningTrips.map((trip): TripRow => ({ kind: 'planning', trip })),
          },
        ]
      : []),
    {
      key: 'saved',
      title: showPlanning ? 'Saved trips' : null,
      data: uniqueById(trips.items).map((trip): TripRow => ({ kind: 'saved', trip })),
    },
  ];

  return (
    <SectionList
      // Native tabs: clears the tab bar and lets content scroll behind it
      contentInsetAdjustmentBehavior="automatic"
      sections={sections}
      stickySectionHeadersEnabled={false}
      keyExtractor={(row) => `${row.kind}-${row.trip.id}`}
      renderSectionHeader={({ section }) =>
        section.title ? (
          <AppText
            variant="headline"
            accessibilityRole="header"
            // The screen already spaces the list from the tabs (SAVED-01a)
            style={[styles.sectionTitle, section.key === 'saved' && styles.laterSection]}>
            {section.title}
          </AppText>
        ) : null
      }
      renderItem={({ item, index, section }) => (
        // Planning's rows first, then the saved trips, counted as one list
        <EntranceItem
          entrance={entrance}
          index={section.key === 'planning' ? index : (showPlanning ? planningTrips.length : 0) + index}>
          {item.kind === 'planning' ? (
            <PlanningTripRow
              trip={item.trip}
              meId={user.id}
              onPress={() => router.push({ pathname: '/trips/[id]', params: { id: item.trip.id, tab: 'bucket' } })}
            />
          ) : (
            <View style={(index > 0 || section.title !== null) && styles.card}>
              <TripCard
                trip={item.trip}
                variant="compact"
                onPress={() => router.push({ pathname: '/trips/[id]', params: { id: item.trip.id } })}
              />
            </View>
          )}
        </EntranceItem>
      )}
      renderSectionFooter={({ section }) => {
        if (section.key === 'planning') {
          return section.data.length > 0 ? (
            <ListFooter list={planning} />
          ) : (
            <ListEmpty list={planning} title="" errorWhat="your Planning trips" />
          );
        }
        return section.data.length > 0 ? (
          <ListFooter list={trips} />
        ) : (
          <ListEmpty
            list={trips}
            cards
            badge
            icon="bookmark-outline"
            title="No saved trips yet"
            description="Tap the bookmark on a trip to keep it here."
            errorWhat="your saved trips"
          />
        );
      }}
      // Planning's pages first, since they're above. After a failed Planning
      // page (its footer offers the retry), Saved trips still load more.
      onEndReached={planning.hasNextPage && !planning.isFetchNextPageError ? planning.loadMore : trips.loadMore}
      onEndReachedThreshold={0.5}
      refreshing={refreshing}
      onRefresh={() => {
        setRefreshing(true);
        void Promise.all([planning.refetch(), trips.refetch()]).finally(() => setRefreshing(false));
      }}
      contentContainerStyle={styles.tripsContent}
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
  // The spinner follows the user's pull, not a background refresh (DATA-1)
  const pull = usePullRefresh(() => posts.refetch());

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
      refreshing={pull.refreshing}
      onRefresh={pull.onRefresh}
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
  // Trips: rows and cards space themselves, so the Planning rows' dividers meet
  tripsContent: {
    flexGrow: 1,
    paddingHorizontal: Spacing.three,
    paddingBottom: Spacing.four,
  },
  sectionTitle: { paddingBottom: Spacing.one },
  laterSection: { paddingTop: Spacing.three },
  card: { paddingTop: Spacing.three },
  // Posts sit further apart than cards, with no divider (SAVED-02)
  posts: { gap: Spacing.five },
});

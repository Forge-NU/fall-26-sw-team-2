import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { FlatList, StyleSheet, useWindowDimensions, View } from 'react-native';
import type { PostResponse, TripResponse } from 'shared-types';

import { getFollowStatus, getMyProfile, getProfile, listUserPosts, listUserTrips } from '@/api/profiles';
import { queryKeys } from '@/api/query-keys';
import { ListEmpty, ListFooter } from '@/components/content/list-states';
import { PostGridSkeleton, PostTile } from '@/components/content/post-tile';
import { EntranceItem } from '@/components/ui/entrance-item';
import { IconButton } from '@/components/ui/icon-button';
import { Screen } from '@/components/ui/screen';
import { ScreenHeader } from '@/components/ui/screen-header';
import { TabBar } from '@/components/ui/tab-bar';
import { Spacing } from '@/constants/theme';
import { useInfiniteList } from '@/hooks/use-infinite-list';
import { useListEntrance } from '@/hooks/use-list-entrance';
import { useSafetyMenu } from '@/hooks/use-safety-menu';
import { useCurrentUser } from '@/lib/current-user';
import { uniqueById } from '@/lib/follow-cache';
import { BackHeader } from './back-header';
import { ProfileHeader, ProfileHeaderSkeleton } from './profile-header';
import { TripRow, TripRowSkeleton } from './trip-row';
import { usePullRefresh } from '@/hooks/use-pull-refresh';

type ProfileTab = 'trips' | 'posts';

const TABS: { key: ProfileTab; label: string }[] = [
  { key: 'trips', label: 'Trips' },
  { key: 'posts', label: 'Posts' },
];

/**
 * A profile (PROF-01a to 03b): header, then Trips / Posts.
 * Without `userId` it's the signed-in user's own profile tab.
 */
export function ProfileView({ userId: routeUserId }: { userId?: string }) {
  const [tab, setTab] = useState<ProfileTab>('trips');
  // The trips rise in on the first open only, not when you come back from Posts
  const [switched, setSwitched] = useState(false);
  const currentUser = useCurrentUser();
  // Two tiles and the gap between them span the screen (the list has no side
  // padding). A fixed size, not flex: 1, so a lone tile in the last row stays
  // half width. From the window rather than onLayout, so the first frame isn't
  // drawn at 0x0.
  const { width: screenWidth } = useWindowDimensions();
  const tileSize = (screenWidth - Spacing.half) / 2;
  // Opening your own profile from a list still counts as your own
  const isOwn = !routeUserId || routeUserId === currentUser.id;
  const userId = isOwn ? currentUser.id : routeUserId;

  const profileQuery = useQuery({
    queryKey: isOwn ? queryKeys.myProfile : queryKeys.profile(userId),
    queryFn: ({ signal }) => (isOwn ? getMyProfile(signal) : getProfile(userId, signal)),
  });
  const followStatus = useQuery({
    queryKey: queryKeys.followStatus(userId),
    queryFn: ({ signal }) => getFollowStatus(userId, signal),
    enabled: !isOwn,
  });

  const trips = useInfiniteList<TripResponse>({
    queryKey: queryKeys.userTripPages(userId),
    fetchPage: (cursor, signal) => listUserTrips(userId, cursor, signal),
    enabled: tab === 'trips',
  });
  const entrance = useListEntrance(!switched && !trips.isPending);
  const posts = useInfiniteList<PostResponse>({
    queryKey: queryKeys.userPosts(userId),
    fetchPage: (cursor, signal) => listUserPosts(userId, cursor, signal),
    enabled: tab === 'posts',
  });

  const openSafetyMenu = useSafetyMenu();
  const profile = profileQuery.data;

  // Your own profile: only the gear, which opens Settings (sign out lives
  // there). Someone else's: Back, and ⋯ for Report and Block (#176 SAFE-1).
  const topBar = (
    <View style={styles.gutter}>
      {isOwn ? (
        <ScreenHeader
          right={
            <IconButton
              icon="settings"
              accessibilityLabel="Settings"
              color="neutral500"
              onPress={() => router.push('/profile/settings')}
            />
          }
        />
      ) : (
        <BackHeader
          right={
            profile ? (
              <IconButton
                icon="ellipsis"
                accessibilityLabel="More options"
                color="neutral500"
                onPress={() =>
                  openSafetyMenu({
                    type: 'user',
                    id: profile.id,
                    owner: { id: profile.id, username: profile.username },
                  })
                }
              />
            ) : null
          }
        />
      )}
    </View>
  );

  const header = (
    <View style={styles.headerBlock}>
      <View style={styles.gutter}>
        {profileQuery.data ? (
          <ProfileHeader
            profile={profileQuery.data}
            isFollowing={isOwn ? null : (followStatus.data?.isFollowing ?? null)}
            isOwn={isOwn}
          />
        ) : (
          <ProfileHeaderSkeleton />
        )}
      </View>
      <View style={styles.gutter}>
        <TabBar
          items={TABS}
          value={tab}
          onChange={(next) => {
            setTab(next);
            setSwitched(true);
          }}
        />
      </View>
    </View>
  );

  // The spinner follows the user's pull, not a background refresh (DATA-1)
  const { refreshing, onRefresh: refresh } = usePullRefresh(() =>
    Promise.all([
      profileQuery.refetch(),
      isOwn ? null : followStatus.refetch(),
      (tab === 'posts' ? posts : trips).refetch(),
    ]),
  );

  return (
    <Screen
      edges={['top']}
      gutters={false}
      flushBottom
      header={topBar}
      // A failed refresh keeps what already loaded (PROF-08a is the first load)
      error={profileQuery.data ? null : profileQuery.error}
      onRetry={() => void profileQuery.refetch()}
      errorWhat="this profile"
      loadError={{ variant: 'badge', icon: 'cloud-offline-outline' }}>
      {tab === 'posts' ? (
        <FlatList
          // Native tabs: clears the tab bar and lets content scroll behind it
          contentInsetAdjustmentBehavior="automatic"
          key="posts"
          data={uniqueById(posts.items)}
          keyExtractor={(post) => post.id}
          numColumns={2}
          columnWrapperStyle={styles.gridRow}
          renderItem={({ item }) => (
            <PostTile
              post={item}
              size={tileSize}
              onPress={() => router.push({ pathname: '/posts/[id]', params: { id: item.id } })}
              style={styles.gridCell}
            />
          )}
          ListHeaderComponent={header}
          ListEmptyComponent={
            // The grid skeleton spans the screen like the tiles (PROF-08c)
            posts.isPending ? (
              <PostGridSkeleton size={tileSize} />
            ) : (
              <View style={styles.gutter}>
                <ListEmpty
                  list={posts}
                  badge
                  icon="images-outline"
                  title="No posts yet"
                  description={isOwn ? 'Photos you add to a trip show up here.' : undefined}
                  errorWhat="these posts"
                />
              </View>
            )
          }
          ListFooterComponent={<ListFooter list={posts} />}
          onEndReached={posts.loadMore}
          onEndReachedThreshold={0.5}
          refreshing={refreshing}
          onRefresh={refresh}
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
        />
      ) : (
        <FlatList
          // Native tabs: clears the tab bar and lets content scroll behind it
          contentInsetAdjustmentBehavior="automatic"
          key="trips"
          data={uniqueById(trips.items)}
          keyExtractor={(trip) => trip.id}
          renderItem={({ item, index }) => (
            <EntranceItem entrance={entrance} index={index} style={styles.gutter}>
              <TripRow
                trip={item}
                onPress={() => router.push({ pathname: '/trips/[id]', params: { id: item.id } })}
              />
            </EntranceItem>
          )}
          ListHeaderComponent={header}
          ListEmptyComponent={
            <View style={styles.gutter}>
              {trips.isPending ? (
                // PROF-08b: trip rows, not the list's default person rows
                [0, 1, 2].map((i) => <TripRowSkeleton key={i} />)
              ) : (
                <ListEmpty
                  list={trips}
                  badge
                  icon="map-outline"
                  title="No trips yet"
                  description={isOwn ? 'Trips you start show up here, drafts included.' : undefined}
                  errorWhat="these trips"
                />
              )}
            </View>
          }
          ListFooterComponent={<ListFooter list={trips} />}
          onEndReached={trips.loadMore}
          onEndReachedThreshold={0.5}
          refreshing={refreshing}
          onRefresh={refresh}
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: Spacing.four, flexGrow: 1 },
  gutter: { paddingHorizontal: Spacing.three },
  // The screen already spaces the header from the top bar; the trips and the
  // grid start 8 under the tabs (PROF-01a, PROF-02a)
  headerBlock: { gap: Spacing.four, paddingBottom: Spacing.two },
  gridRow: { gap: Spacing.half },
  gridCell: { marginBottom: Spacing.half },
});

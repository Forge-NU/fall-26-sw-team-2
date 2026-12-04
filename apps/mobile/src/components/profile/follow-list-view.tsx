import { router } from 'expo-router';
import { FlatList, StyleSheet, View } from 'react-native';
import type { FollowListUser } from 'shared-types';

import { followListFetchers, type FollowList } from '@/api/profiles';
import { queryKeys } from '@/api/query-keys';
import { ListEmpty, ListFooter } from '@/components/content/list-states';
import { UserRow } from '@/components/content/user-row';
import { Screen } from '@/components/ui/screen';
import { Spacing } from '@/constants/theme';
import { useFollow } from '@/hooks/use-follow';
import { useInfiniteList } from '@/hooks/use-infinite-list';
import { useCurrentUser } from '@/lib/current-user';
import { uniqueById } from '@/lib/follow-cache';
import { BackHeader } from './back-header';

/** Followers or Following (PROF-04a, 05a), with a follow button on everyone but you. */
export function FollowListView({ userId, list }: { userId: string; list: FollowList }) {
  const currentUser = useCurrentUser();
  const people = useInfiniteList<FollowListUser>({
    queryKey: queryKeys.followList(userId, list),
    fetchPage: (cursor, signal) => followListFetchers[list](userId, cursor, signal),
  });
  const followers = list === 'followers';

  return (
    <Screen edges={['top']} flushBottom header={<BackHeader title={followers ? 'Followers' : 'Following'} />}>
      <FlatList
        // Native tabs: clears the tab bar and lets content scroll behind it
        contentInsetAdjustmentBehavior="automatic"
        data={uniqueById(people.items)}
        keyExtractor={(user) => user.id}
        renderItem={({ item }) => <FollowRow user={item} isMe={item.id === currentUser.id} />}
        ItemSeparatorComponent={Separator}
        ListEmptyComponent={
          <ListEmpty
            list={people}
            badge
            icon="people-outline"
            title={followers ? 'No followers yet' : 'Not following anyone yet'}
            errorWhat={followers ? 'followers' : 'following'}
          />
        }
        ListFooterComponent={<ListFooter list={people} />}
        onEndReached={people.loadMore}
        onEndReachedThreshold={0.5}
        refreshing={people.isRefetching}
        onRefresh={() => void people.refetch()}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      />
    </Screen>
  );
}

function FollowRow({ user, isMe }: { user: FollowListUser; isMe: boolean }) {
  const { toggle } = useFollow(user.id);
  return (
    <UserRow
      user={user}
      onPress={() =>
        isMe ? router.navigate('/profile') : router.push({ pathname: '/profile/users/[id]', params: { id: user.id } })
      }
      action={
        isMe
          ? undefined
          : {
              title: user.isFollowing ? 'Following' : 'Follow',
              variant: user.isFollowing ? 'secondary' : 'tinted',
              onPress: () => toggle(user.isFollowing),
            }
      }
    />
  );
}

function Separator() {
  return <View style={styles.separator} />;
}

const styles = StyleSheet.create({
  content: { paddingBottom: Spacing.four, flexGrow: 1 },
  separator: { height: Spacing.three },
});

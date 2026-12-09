import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { FlatList, StyleSheet } from 'react-native';
import type { PostLikerResponse } from 'shared-types';

import { ApiError } from '@/api/client';
import { listPostLikes } from '@/api/engagement';
import { getMyProfile } from '@/api/profiles';
import { queryKeys } from '@/api/query-keys';
import { ListEmpty, ListFooter } from '@/components/content/list-states';
import { UserRow } from '@/components/content/user-row';
import { EmptyState } from '@/components/ui/empty-state';
import { Screen } from '@/components/ui/screen';
import { ScreenHeader } from '@/components/ui/screen-header';
import { Spacing } from '@/constants/theme';
import { useInfiniteList } from '@/hooks/use-infinite-list';
import { useOpenProfile } from '@/hooks/use-open-profile';
import { toggleFollow } from '@/lib/engagement';
import { engagementKeys, uniqueById } from '@/lib/engagement-cache';

/** Who liked a post, newest first, with a follow button on everyone but you (POST-06). */
export function PostLikesView({ postId }: { postId: string }) {
  const me = useQuery({ queryKey: queryKeys.myProfile, queryFn: ({ signal }) => getMyProfile(signal) });
  const likers = useInfiniteList<PostLikerResponse>({
    queryKey: engagementKeys.likes(postId),
    fetchPage: (cursor, signal) => listPostLikes(postId, cursor, signal),
  });
  const deleted = likers.error instanceof ApiError && likers.error.status === 404;
  const back = () =>
    router.canGoBack() ? router.back() : router.replace({ pathname: '/posts/[id]', params: { id: postId } });

  return (
    <Screen
      header={
        <ScreenHeader
          title="Likes"
          left={{ icon: 'chevron-left', label: 'Back', onPress: back, color: 'neutral500' }}
        />
      }>
      {deleted ? (
        <EmptyState
          variant="badge"
          icon="alert-circle-outline"
          title="Post no longer available"
          description="It may have been deleted."
          action={{ title: 'Go back', variant: 'primary', onPress: back }}
          style={styles.centered}
        />
      ) : (
        <FlatList
          data={uniqueById(likers.items)}
          keyExtractor={(user) => user.id}
          renderItem={({ item }) => <LikerRow user={item} isMe={item.id === me.data?.id} />}
          ListEmptyComponent={<ListEmpty list={likers} badge icon="heart-outline" title="No likes yet" />}
          ListFooterComponent={<ListFooter list={likers} />}
          onEndReached={likers.loadMore}
          onEndReachedThreshold={0.5}
          refreshing={likers.isRefetching && !likers.isFetchingNextPage}
          onRefresh={() => void likers.refetch()}
          contentContainerStyle={styles.content}
        />
      )}
    </Screen>
  );
}

function LikerRow({ user, isMe }: { user: PostLikerResponse; isMe: boolean }) {
  const openProfile = useOpenProfile();
  return (
    <UserRow
      user={user}
      divided
      subtitle={isMe ? 'You' : undefined}
      onPress={() => openProfile(user.id)}
      action={
        isMe
          ? undefined
          : {
              title: user.isFollowing ? 'Following' : 'Follow',
              variant: user.isFollowing ? 'secondary' : 'tinted',
              onPress: () => toggleFollow(user),
            }
      }
    />
  );
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, paddingTop: Spacing.two, paddingBottom: Spacing.four },
  centered: { alignSelf: 'center', marginTop: Spacing.five },
});

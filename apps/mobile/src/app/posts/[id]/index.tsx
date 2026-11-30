import { router, useLocalSearchParams } from 'expo-router';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { ApiError, getErrorMessage } from '@/api/client';
import { PostDetail } from '@/components/posts/post-detail';
import { IconButton } from '@/components/ui/icon-button';
import { Screen } from '@/components/ui/screen';
import { ScreenHeader } from '@/components/ui/screen-header';
import { useToast } from '@/components/ui/toast-provider';
import { ButtonTokens } from '@/constants/button-tokens';
import { Theme } from '@/constants/theme';
import { useDeletePost, usePost } from '@/hooks/use-post';
import { confirmAction } from '@/lib/confirm';
import { useCurrentUser } from '@/lib/current-user';

const POST_ERRORS = { 404: 'It may have been deleted.', other: "Couldn't delete the post. Try again." };

/**
 * One post (#43 POST-3, frames POST-01 and POST-02), with its comments in a
 * sheet (`./comments`).
 * The post's owner can edit or delete it. A deleted post, or one in someone
 * else's draft trip, is a 404 (POST-07).
 */
export default function PostDetailScreen() {
  const { id, from } = useLocalSearchParams<{ id: string; from?: string }>();
  const post = usePost(id);
  const user = useCurrentUser();
  const deletePost = useDeletePost(post.data);
  const { showToast } = useToast();

  const isOwner = post.data?.author.id === user.id;
  const gone = post.error instanceof ApiError && post.error.status === 404;
  const deleting = deletePost.isPending;
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

  const confirmDelete = () =>
    confirmAction({
      title: 'Delete this post?',
      message: "Its photos, likes and comments go too. You can't undo this.",
      confirmLabel: 'Delete',
      destructive: true,
      onConfirm: () =>
        deletePost.mutate(undefined, {
          onSuccess: () => {
            showToast({ message: 'Post deleted', variant: 'success' });
            back();
          },
          onError: (error) => {
            showToast({ message: getErrorMessage(error, POST_ERRORS), variant: 'error' });
          },
        }),
    });

  // The owner's actions. "Use as trip photo" (#163) and, for everyone else,
  // report and block join these later, so keep the list short.
  const actions = isOwner ? (
    <>
      <IconButton
        icon="pencil"
        color="neutral500"
        accessibilityLabel="Edit post"
        disabled={deleting}
        onPress={() => router.push({ pathname: '/posts/[id]/edit', params: { id } })}
      />
      {deleting ? (
        <View accessible accessibilityLabel="Deleting post" style={styles.busy}>
          <ActivityIndicator color={Theme.colors.iconInactive} />
        </View>
      ) : (
        <IconButton icon="trash" color="neutral500" accessibilityLabel="Delete post" onPress={confirmDelete} />
      )}
    </>
  ) : null;

  return (
    <Screen
      scroll
      loading={post.isPending}
      // A 404 wins over cached data: the post was deleted while this was open
      error={post.data && !gone ? null : post.error}
      onRetry={gone ? undefined : () => void post.refetch()}
      refreshing={post.isRefetching}
      onRefresh={() => void post.refetch()}
      errorWhat="this post"
      errorState={
        gone
          ? {
              variant: 'badge',
              icon: 'alert-circle-outline',
              title: 'Post no longer available',
              description: 'It may have been deleted.',
              action: { title: 'Go back', onPress: back },
            }
          : undefined
      }
      header={
        <ScreenHeader
          title="Post"
          left={{ icon: 'chevron-left', label: 'Back', onPress: back, color: 'neutral500' }}
          right={actions}
        />
      }>
      {post.data ? (
        <View
          pointerEvents={deleting ? 'none' : 'auto'}
          accessibilityState={{ busy: deleting }}
          style={deleting && styles.deleting}>
          <PostDetail
            post={post.data}
            fromTrip={from === 'trip'}
            onCommentPress={() => router.push({ pathname: '/posts/[id]/comments', params: { id } })}
          />
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  busy: {
    width: ButtonTokens.minHeight,
    height: ButtonTokens.minHeight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deleting: { opacity: ButtonTokens.disabledOpacity },
});

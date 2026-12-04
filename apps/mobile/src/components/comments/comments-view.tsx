import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useRef, useState, type ReactElement } from 'react';
import { FlatList, StyleSheet, View, type TextInputInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { CommentResponse } from 'shared-types';

import { ApiError } from '@/api/client';
import { listComments } from '@/api/comments';
import { getMyProfile } from '@/api/profiles';
import { queryKeys } from '@/api/query-keys';
import { ListEmpty, ListFooter } from '@/components/content/list-states';
import { EmptyState } from '@/components/ui/empty-state';
import { Spacing } from '@/constants/theme';
import { useCreateComment, useDeleteComment } from '@/hooks/use-comments';
import { useInfiniteList } from '@/hooks/use-infinite-list';
import { useKeyboardInset } from '@/hooks/use-keyboard-inset';
import { commentDeleteMessage, commentKeys, replyPrefill } from '@/lib/comment-cache';
import { confirmAction } from '@/lib/confirm';
import { uniqueById } from '@/lib/engagement-cache';
import { CommentComposer } from './comment-composer';
import { CommentThread } from './comment-row';

/**
 * A post's comments, oldest first, Instagram-style: replies sit one level
 * under each comment behind "View replies", and the composer stays at the bottom.
 * It fills its container down to the bottom of the screen, and keeps the
 * composer above the keyboard, or above the home indicator when it's down.
 * Post detail opens it in the comments sheet (`app/posts/[id]/comments.tsx`).
 */
export function CommentsView({
  postId,
  header,
}: {
  postId: string;
  /** Stays put above the comments, e.g. the sheet's title */
  header?: ReactElement;
}) {
  const me = useQuery({ queryKey: queryKeys.myProfile, queryFn: ({ signal }) => getMyProfile(signal) });
  const myId = me.data?.id;
  const comments = useInfiniteList<CommentResponse>({
    queryKey: commentKeys.list(postId),
    fetchPage: (cursor, signal) => listComments(postId, cursor, signal),
  });
  const keyboardInset = useKeyboardInset();
  const insets = useSafeAreaInsets();
  const create = useCreateComment(postId);
  const remove = useDeleteComment(postId);

  const input = useRef<TextInputInstance>(null);
  const [text, setText] = useState('');
  const [replyingTo, setReplyingTo] = useState<CommentResponse | null>(null);
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());

  const deleted = comments.error instanceof ApiError && comments.error.status === 404;
  const items = uniqueById(comments.items);
  const empty = items.length === 0;

  const toggleReplies = (id: string, open = !expanded.has(id)) =>
    setExpanded((current) => {
      const next = new Set(current);
      if (open) next.add(id);
      else next.delete(id);
      return next;
    });

  const reply = (comment: CommentResponse) => {
    setReplyingTo(comment);
    setText(replyPrefill(comment, myId));
    input.current?.focus();
  };

  const cancelReply = () => {
    setReplyingTo(null);
    setText('');
  };

  const send = (body: string) =>
    create.mutate(
      { body, parent: replyingTo },
      {
        onSuccess: (comment) => {
          if (comment.parentCommentId) toggleReplies(comment.parentCommentId, true);
          setReplyingTo(null);
          setText('');
        },
      },
    );

  const confirmDelete = (comment: CommentResponse) => {
    confirmAction({
      title: 'Delete this comment?',
      message: commentDeleteMessage(comment),
      confirmLabel: 'Delete',
      destructive: true,
      onConfirm: () => remove.mutate(comment),
    });
  };

  if (deleted) {
    return (
      <View style={[styles.body, { paddingBottom: insets.bottom }]}>
        {header}
        <EmptyState
          icon="alert-circle-outline"
          title="Post no longer available"
          description="It may have been deleted."
          action={{ title: 'Close', variant: 'primary', onPress: () => router.back() }}
          style={styles.centered}
        />
      </View>
    );
  }

  return (
    <View style={[styles.body, { paddingBottom: Math.max(keyboardInset, insets.bottom) }]}>
      {header}
      {/* A real view around the list keeps react-native-screens from finding it. A form sheet
          resizes the scroll view it finds to the whole sheet, natively, which drew the empty
          state over the title, off center */}
      <View collapsable={false} style={styles.list}>
        <FlatList
          data={items}
          keyExtractor={(comment) => comment.id}
          renderItem={({ item }) => (
            <CommentThread
              comment={item}
              expanded={expanded.has(item.id)}
              onToggleReplies={() => toggleReplies(item.id)}
              myId={myId}
              onReply={reply}
              onDelete={confirmDelete}
            />
          )}
          ListEmptyComponent={
            // The empty and error states sit in the middle of the sheet; the skeletons stay at the top
            <View style={!comments.isPending && styles.emptyCentered}>
              <ListEmpty
                list={comments}
                badge
                icon="chatbubble-outline"
                title="No comments yet"
                description="Ask about a place or say what you liked."
                style={styles.emptyBadge}
              />
            </View>
          }
          // With no rows there's no next page to load, and the footer's empty cell
          // plus the list's gap would push the centered empty state up
          ListFooterComponent={empty ? undefined : <ListFooter list={comments} />}
          onEndReached={comments.loadMore}
          onEndReachedThreshold={0.5}
          refreshing={comments.isRefetching && !comments.isFetchingNextPage}
          onRefresh={() => void comments.refetch()}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[styles.content, empty && styles.contentEmpty]}
        />
      </View>
      <CommentComposer
        ref={input}
        text={text}
        onChangeText={setText}
        replyingTo={replyingTo}
        onCancelReply={cancelReply}
        myId={myId}
        sending={create.isPending}
        onSend={send}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  body: { flex: 1 },
  list: { flex: 1 },
  content: { flexGrow: 1, gap: Spacing.two, paddingHorizontal: Spacing.three, paddingBottom: Spacing.three },
  // Nothing under the empty state, so it centers in the whole list
  contentEmpty: { paddingBottom: 0 },
  centered: { alignSelf: 'center', marginTop: Spacing.five },
  // Fills the list's grown content container, so the badge centers between the
  // title and the composer. That only holds with no footer and no bottom padding (contentEmpty).
  emptyCentered: { flex: 1, justifyContent: 'center' },
  // The badge's own 32pt top and bottom padding would make it taller than the
  // list at half height (about 205pt on a 6.1" iPhone), and a scroll view top-aligns
  // content that overflows it. Centering already spaces it, so drop the padding.
  emptyBadge: { paddingVertical: 0 },
});

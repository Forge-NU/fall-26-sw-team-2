import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import type { CommentResponse } from 'shared-types';

import { listReplies } from '@/api/comments';
import { getErrorMessage } from '@/api/client';
import { AppText } from '@/components/ui/app-text';
import { Avatar } from '@/components/ui/avatar';
import { ContentTokens } from '@/constants/content-tokens';
import { AvatarTokens } from '@/constants/avatar-tokens';
import { Spacing, Theme } from '@/constants/theme';
import { useInfiniteList } from '@/hooks/use-infinite-list';
import { commentKeys, formatTimeAgo } from '@/lib/comment-cache';
import { uniqueById } from '@/lib/engagement-cache';
import { displayName } from '@/lib/display-name';

type CommentActions = {
  myId: string | undefined;
  onReply: (comment: CommentResponse) => void;
  onDelete: (comment: CommentResponse) => void;
};

type CommentThreadProps = CommentActions & {
  comment: CommentResponse;
  expanded: boolean;
  onToggleReplies: () => void;
};

/** A top-level comment, with its replies behind "View replies". */
export function CommentThread({ comment, expanded, onToggleReplies, ...actions }: CommentThreadProps) {
  return (
    <View>
      <CommentRow comment={comment} {...actions} />
      {comment.replyCount > 0 && (
        <View style={styles.replies}>
          {expanded && <Replies comment={comment} {...actions} />}
          <TextAction
            label={expanded ? 'Hide replies' : `View replies (${comment.replyCount})`}
            accent
            onPress={onToggleReplies}
          />
        </View>
      )}
    </View>
  );
}

function Replies({ comment, ...actions }: CommentActions & { comment: CommentResponse }) {
  const replies = useInfiniteList<CommentResponse>({
    queryKey: commentKeys.replies(comment.id),
    fetchPage: (cursor, signal) => listReplies(comment.id, cursor, signal),
  });

  if (replies.isPending) return <ActivityIndicator color={Theme.colors.iconInactive} style={styles.loading} />;
  if (replies.isError && !replies.items.length) {
    return (
      <View style={styles.repliesError}>
        <AppText variant="footnote" color="textSecondary">
          {getErrorMessage(replies.error)}
        </AppText>
        <TextAction label="Try again" onPress={() => void replies.refetch()} />
      </View>
    );
  }
  return (
    <>
      {uniqueById(replies.items).map((reply) => (
        <CommentRow key={reply.id} comment={reply} reply {...actions} />
      ))}
      {replies.hasNextPage && (
        <TextAction
          label={replies.isFetchingNextPage ? 'Loading…' : 'View more replies'}
          accent
          onPress={() => void replies.fetchNextPage()}
        />
      )}
    </>
  );
}

/** Username in Label, time in Footnote, text in Subhead (Figma: Comment row). A reply has the small avatar. */
function CommentRow({
  comment,
  reply = false,
  myId,
  onReply,
  onDelete,
}: CommentActions & { comment: CommentResponse; reply?: boolean }) {
  const { author, replyTo } = comment;
  const name = displayName(author);
  const mine = author.id === myId;
  return (
    <View style={styles.row}>
      <Avatar name={name} uri={author.avatarUrl} size={reply ? 'chip' : 'row'} />
      <View style={styles.copy}>
        <View style={styles.meta}>
          <AppText variant="label" numberOfLines={1} style={styles.name}>
            {author.username}
          </AppText>
          <AppText variant="footnote" color="textSecondary">
            {formatTimeAgo(comment.createdAt)}
          </AppText>
        </View>
        <AppText variant="subhead">
          {replyTo && <AppText color="textAccent">@{replyTo.username} </AppText>}
          {comment.body}
        </AppText>
        <View style={styles.actions}>
          <TextAction label="Reply" accessibilityLabel={`Reply to @${author.username}`} onPress={() => onReply(comment)} />
          {mine && <TextAction label="Delete" accessibilityLabel="Delete your comment" onPress={() => onDelete(comment)} />}
        </View>
      </View>
    </View>
  );
}

function TextAction({
  label,
  accessibilityLabel,
  accent = false,
  onPress,
}: {
  label: string;
  accessibilityLabel?: string;
  /** Coral, for the thread's View replies and Hide replies */
  accent?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      onPress={onPress}
      hitSlop={ACTION_HIT_SLOP}
      style={({ pressed }) => [styles.action, pressed && styles.pressed]}>
      <AppText variant="footnote" color={accent ? 'textAccent' : 'textSecondary'}>
        {label}
      </AppText>
    </Pressable>
  );
}

// Each link is 44 points tall itself (`styles.action`): hitSlop can't reach past
// the parent row, which is only as tall as its children, so on Android slop
// alone wouldn't make the 44 point minimum. The sideways slop fits in the gaps.
const ACTION_HIT_SLOP = { left: Spacing.two, right: Spacing.two };

const styles = StyleSheet.create({
  replies: {
    // Lines replies up under the parent's text, past its avatar (52)
    paddingLeft: AvatarTokens.sizes.row.diameter + Spacing.twelve,
    // Room under the thread's last link, like the kit's Thread link
    paddingBottom: Spacing.two,
  },
  // No bottom padding: the 44 point Reply and Delete links already leave room
  // under the text, so padding here doubled the gap above the next row or link
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.twelve, paddingTop: Spacing.two },
  copy: { flex: 1, minWidth: 0, gap: Spacing.one },
  meta: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  name: { flexShrink: 1 },
  actions: { flexDirection: 'row', gap: Spacing.three },
  action: { alignSelf: 'flex-start', justifyContent: 'center', minHeight: ContentTokens.actionSize },
  pressed: { opacity: ContentTokens.pressedOpacity },
  loading: { alignSelf: 'flex-start', paddingVertical: Spacing.two },
  repliesError: { gap: Spacing.one },
});

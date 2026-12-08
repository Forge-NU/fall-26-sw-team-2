import { ActivityIndicator, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import type { CommentResponse } from 'shared-types';

import { listReplies } from '@/api/comments';
import { getErrorMessage } from '@/api/client';
import { AppText } from '@/components/ui/app-text';
import { Avatar } from '@/components/ui/avatar';
import { ContentTokens } from '@/constants/content-tokens';
import { AvatarTokens } from '@/constants/avatar-tokens';
import { Spacing, Theme, Typography } from '@/constants/theme';
import { useInfiniteList } from '@/hooks/use-infinite-list';
import { useOpenProfile } from '@/hooks/use-open-profile';
import { useSafetyMenu } from '@/hooks/use-safety-menu';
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
  const openProfile = useOpenProfile();
  const openAuthor = () => openProfile(author.id);
  // Report or block the author (#176 SAFE-1). Blocking refreshes every list,
  // so the sheet's comments drop theirs; it doesn't navigate away.
  const openSafetyMenu = useSafetyMenu({ onBlocked: () => {} });
  return (
    <View style={styles.row}>
      {/* The name below is the one VoiceOver stop for their profile */}
      <Pressable onPress={openAuthor} accessible={false} importantForAccessibility="no-hide-descendants">
        <Avatar name={name} uri={author.avatarUrl} size={reply ? 'chip' : 'row'} />
      </Pressable>
      <View style={styles.copy}>
        <View style={styles.meta}>
          <Pressable
            accessibilityRole="link"
            accessibilityLabel={`${name}, @${author.username}`}
            accessibilityHint="Opens their profile"
            onPress={openAuthor}
            hitSlop={Spacing.one}
            style={styles.name}>
            <AppText variant="label" numberOfLines={1}>
              {author.username}
            </AppText>
          </Pressable>
          <AppText variant="footnote" color="textSecondary">
            {formatTimeAgo(comment.createdAt)}
          </AppText>
        </View>
        {/* The mention reads in the body's color (POST-03b, 03c) */}
        <AppText variant="subhead">
          {replyTo && `@${replyTo.username} `}
          {comment.body}
        </AppText>
        <View style={styles.actions}>
          <TextAction
            label="Reply"
            accessibilityLabel={`Reply to @${author.username}`}
            onPress={() => onReply(comment)}
            style={styles.rowAction}
          />
          {mine ? (
            <TextAction
              label="Delete"
              accessibilityLabel="Delete your comment"
              onPress={() => onDelete(comment)}
              style={styles.rowAction}
            />
          ) : (
            <TextAction
              label="Report"
              accessibilityLabel={`Report or block @${author.username}`}
              onPress={() =>
                openSafetyMenu({
                  type: 'comment',
                  id: comment.id,
                  owner: { id: author.id, username: author.username },
                })
              }
              style={styles.rowAction}
            />
          )}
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
  style,
}: {
  label: string;
  accessibilityLabel?: string;
  /** Coral, for the thread's View replies and Hide replies */
  accent?: boolean;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      onPress={onPress}
      hitSlop={ACTION_HIT_SLOP}
      style={({ pressed }) => [styles.action, style, pressed && styles.pressed]}>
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

// A link's spare height: its 44 point box minus the footnote line
const ACTION_SLACK = ContentTokens.actionSize - Typography.footnote.lineHeight;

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
  // Reply and Delete keep their 44 point boxes, but the spare height sits above
  // the text, tucked under the comment body (nothing to tap there), not below it.
  // So the links sit the column's usual gap under the body, like the body under the
  // username, and the thread's View or Hide replies link and the next comment sit
  // close under them, without any tap areas overlapping.
  actions: { flexDirection: 'row', gap: Spacing.three, marginTop: -(ACTION_SLACK - Spacing.one) },
  action: { alignSelf: 'flex-start', justifyContent: 'center', minHeight: ContentTokens.actionSize },
  rowAction: { justifyContent: 'flex-end', paddingBottom: Spacing.one },
  pressed: { opacity: ContentTokens.pressedOpacity },
  loading: { alignSelf: 'flex-start', paddingVertical: Spacing.two },
  repliesError: { gap: Spacing.one },
});

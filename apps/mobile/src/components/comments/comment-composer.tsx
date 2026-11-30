import type { Ref } from 'react';
import { StyleSheet, View, type TextInputInstance } from 'react-native';
import type { CommentResponse } from 'shared-types';

import { AppText } from '@/components/ui/app-text';
import { IconButton } from '@/components/ui/icon-button';
import { Input } from '@/components/ui/input';
import { CommentTokens as T } from '@/constants/comment-tokens';
import { Spacing, Theme } from '@/constants/theme';
import { bodyToSend, canSendComment, COMMENT_MAX_LENGTH, commentLength } from '@/lib/comment-cache';

// The counter shows once you're this close to the limit
const COUNTER_FROM = COMMENT_MAX_LENGTH - 50;

type CommentComposerProps = {
  text: string;
  onChangeText: (text: string) => void;
  replyingTo: CommentResponse | null;
  onCancelReply: () => void;
  myId: string | undefined;
  sending: boolean;
  onSend: (body: string) => void;
  ref?: Ref<TextInputInstance>;
};

/** The comment box under the list. Post is off when it's empty or over 500 characters. */
export function CommentComposer({
  text,
  onChangeText,
  replyingTo,
  onCancelReply,
  myId,
  sending,
  onSend,
  ref,
}: CommentComposerProps) {
  const body = bodyToSend(text, replyingTo, myId);
  const length = commentLength(body);
  const over = length > COMMENT_MAX_LENGTH;
  const canSend = canSendComment(body) && !sending;

  return (
    <View style={styles.composer}>
      {replyingTo && (
        <View style={styles.replying}>
          <AppText variant="footnote" color="textSecondary" style={styles.replyingText}>
            Replying to @{replyingTo.author.username}
          </AppText>
          <IconButton
            icon="x"
            iconSize={Spacing.three}
            color="neutral500"
            accessibilityLabel="Cancel reply"
            onPress={onCancelReply}
          />
        </View>
      )}
      <View style={styles.row}>
        <Input
          ref={ref}
          value={text}
          onChangeText={onChangeText}
          placeholder={replyingTo ? `Reply to @${replyingTo.author.username}…` : 'Add a comment…'}
          accessibilityLabel={replyingTo ? `Reply to @${replyingTo.author.username}` : 'Add a comment'}
          multiline
          variant="bare"
          editable={!sending}
          error={over ? `Comments can be up to ${COMMENT_MAX_LENGTH} characters` : undefined}
          containerStyle={styles.input}
          style={styles.field}
        />
        <IconButton
          icon="send"
          // Dimmed until there's something to send (Figma: Comment composer)
          color={canSend ? 'coral500' : 'neutral500'}
          accessibilityLabel={replyingTo ? 'Post reply' : 'Post comment'}
          disabled={!canSend}
          onPress={() => onSend(body)}
        />
      </View>
      {length >= COUNTER_FROM && (
        <AppText
          variant="footnote"
          color={over ? 'error' : 'textSecondary'}
          accessibilityLiveRegion="polite"
          style={styles.counter}>
          {length}/{COMMENT_MAX_LENGTH}
        </AppText>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  composer: {
    gap: Spacing.one,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Theme.colors.border,
    backgroundColor: Theme.colors.background,
  },
  replying: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  replyingText: { flexShrink: 1 },
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: Spacing.two },
  input: { flex: 1, width: undefined },
  // The filled pill; `bare` drops Input's outlined box
  field: {
    minHeight: T.fieldMinHeight,
    paddingHorizontal: T.fieldPaddingHorizontal,
    paddingVertical: T.fieldPaddingVertical,
    borderRadius: T.fieldRadius,
    backgroundColor: T.fieldBackground,
  },
  counter: { alignSelf: 'flex-end' },
});

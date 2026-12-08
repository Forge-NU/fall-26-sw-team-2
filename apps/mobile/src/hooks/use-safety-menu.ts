import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useCallback } from 'react';
import { ActionSheetIOS, Alert, Platform } from 'react-native';
import type { ReportReason, ReportTargetType } from 'shared-types';

import { blockUser, reportContent } from '@/api/safety';
import { showToast } from '@/lib/toast';

// Report and block (#176 SAFE-1, PROF-10a to 10e). iOS's own action sheets,
// with an alert fallback elsewhere, like the profile photo choices.

const REASONS: { value: ReportReason; label: string }[] = [
  { value: 'spam', label: 'Spam' },
  { value: 'harassment', label: 'Harassment or bullying' },
  { value: 'hate', label: 'Hate speech' },
  { value: 'nudity', label: 'Nudity or sexual content' },
  { value: 'violence', label: 'Violence or threats' },
  { value: 'self_harm', label: 'Self-harm' },
  { value: 'impersonation', label: 'Pretending to be someone else' },
  { value: 'other', label: 'Something else' },
];

const NOUN: Record<ReportTargetType, string> = {
  post: 'post',
  comment: 'comment',
  story: 'story',
  user: 'account',
};

export type SafetyTarget = {
  type: ReportTargetType;
  /** The post, comment or story id, or the user's id for an account */
  id: string;
  /** Who made it (or the account itself), offered as Block @username */
  owner: { id: string; username: string | null };
};

type Options = {
  /** After a block, e.g. leave the blocked person's profile. Defaults to going back. */
  onBlocked?: () => void;
};

function pick(title: string, options: string[], destructive: number | undefined, onPick: (index: number) => void) {
  if (Platform.OS === 'ios') {
    ActionSheetIOS.showActionSheetWithOptions(
      { title, options: [...options, 'Cancel'], cancelButtonIndex: options.length, destructiveButtonIndex: destructive },
      (index) => {
        if (index < options.length) onPick(index);
      },
    );
    return;
  }
  Alert.alert(title, undefined, [
    ...options.map((text, index) => ({
      text,
      style: index === destructive ? ('destructive' as const) : ('default' as const),
      onPress: () => onPick(index),
    })),
    { text: 'Cancel', style: 'cancel' as const },
  ]);
}

/**
 * Opens the Report / Block menu for someone else's post, comment, story or
 * profile. Callers don't show it on your own things.
 */
export function useSafetyMenu({ onBlocked }: Options = {}) {
  const queryClient = useQueryClient();

  const report = useCallback((target: SafetyTarget) => {
    pick(
      `Why are you reporting this ${NOUN[target.type]}?`,
      REASONS.map((r) => r.label),
      undefined,
      (index) => {
        reportContent({ targetType: target.type, targetId: target.id, reason: REASONS[index].value })
          .then(() =>
            showToast({ message: "Thanks for letting us know. We'll review it within 24 hours.", variant: 'success' }),
          )
          .catch(() => showToast({ message: "Couldn't send the report. Try again.", variant: 'error' }));
      },
    );
  }, []);

  const block = useCallback(
    (owner: SafetyTarget['owner']) => {
      const name = owner.username ? `@${owner.username}` : 'this account';
      Alert.alert(
        `Block ${name}?`,
        "They won't be able to see your trips, posts, stories or profile, or follow, comment on or invite you. They won't be told.",
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Block',
            style: 'destructive',
            onPress: () => {
              blockUser(owner.id)
                .then(async () => {
                  showToast({ message: `Blocked ${name}`, variant: 'success' });
                  // Their content is in many lists (feed, stories, comments,
                  // search, the map), so refresh everything rather than miss one
                  await queryClient.invalidateQueries();
                  if (onBlocked) onBlocked();
                  else if (router.canGoBack()) router.back();
                })
                .catch(() => showToast({ message: "Couldn't block. Try again.", variant: 'error' }));
            },
          },
        ],
      );
    },
    [onBlocked, queryClient],
  );

  return useCallback(
    (target: SafetyTarget) => {
      const name = target.owner.username ? `@${target.owner.username}` : 'account';
      pick('', [`Report ${NOUN[target.type]}`, `Block ${name}`], 1, (index) => {
        if (index === 0) report(target);
        else block(target.owner);
      });
    },
    [block, report],
  );
}

import { Pressable, StyleSheet, View } from 'react-native';
import type { NotificationResponse, TripInviteStatus } from 'shared-types';

import { Icon, type IconName } from '@/components/icon';
import { AppText } from '@/components/ui/app-text';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Pop } from '@/components/ui/pop';
import { Skeleton } from '@/components/ui/skeleton';
import { NotificationTokens as T } from '@/constants/notification-tokens';
import { Radii, Spacing, Theme } from '@/constants/theme';
import { useAnswerInvite, type InviteAnswer } from '@/hooks/use-notifications';
import { useOpenProfile } from '@/hooks/use-open-profile';
import { formatTimeAgo } from '@/lib/comment-cache';
import { INVITE_STATE_TEXT, MEMBERS_SEE_DRAFTS, notificationParts, notificationTripId } from '@/lib/notifications';

type NotificationRowProps = {
  notification: NotificationResponse;
  /** Shows a dot: unread when the list loaded, before the inbox marked it read */
  unread: boolean;
  onOpenTrip: (tripId: string) => void;
};

const STATE_ICONS: Record<Exclude<TripInviteStatus, 'pending'>, IconName> = {
  accepted: 'check',
  declined: 'x',
  cancelled: 'circle-minus',
};

/**
 * A trip invite (Accept / Decline while pending, its state after) or someone
 * joining your trip (NOTIF-02): avatar, name, what happened, and only the
 * time. Rows for a trip you're on open it.
 */
export function NotificationRow({ notification, unread, onOpenTrip }: NotificationRowProps) {
  const answer = useAnswerInvite();
  const openProfile = useOpenProfile();
  const openActor = () => openProfile(notification.actor.id);
  const { name, verb, trip } = notificationParts(notification);
  // Not until the accept goes through, even though the row already says you joined
  const tripId = answer.isPending ? null : notificationTripId(notification);
  const status = notification.type === 'trip_invite' ? (notification.invite?.status ?? null) : null;

  const respond = (inviteAnswer: InviteAnswer) => {
    const invite = notification.invite;
    if (!invite) return;
    answer.mutate(
      { inviteId: invite.id, answer: inviteAnswer },
      {
        onSuccess: () => {
          if (inviteAnswer === 'accepted' && MEMBERS_SEE_DRAFTS && notification.trip) onOpenTrip(notification.trip.id);
        },
      },
    );
  };

  const content = (
    <View style={styles.row}>
      {/* Their face and name open their profile; the rest of the row opens the trip */}
      <Pressable onPress={openActor} accessible={false} importantForAccessibility="no-hide-descendants">
        <Avatar name={name} uri={notification.actor.avatarUrl} size={T.avatarSize} />
      </Pressable>
      <View style={styles.main}>
        <View style={styles.nameRow}>
          <Pressable
            accessibilityRole="link"
            accessibilityHint="Opens their profile"
            onPress={openActor}
            style={styles.name}>
            <AppText variant="headline" numberOfLines={1}>
              {name}
            </AppText>
          </Pressable>
          {unread ? <View accessibilityLabel="Unread" style={styles.dot} /> : null}
        </View>
        <AppText variant="subhead">{`${verb.trim()} ${trip}`}</AppText>
        <AppText variant="footnote" color="textSecondary">
          {formatTimeAgo(notification.createdAt)}
        </AppText>
        {/* Accepting pops the new state once. Accept's own press already gave the haptic */}
        <Pop on={status === 'accepted'} haptic={false} style={styles.popOrigin}>
        {status === 'pending' ? (
          <View style={styles.buttons}>
            <Button title="Accept" size="small" variant="primary" onPress={() => respond('accepted')} />
            <Button title="Decline" size="small" variant="secondary" onPress={() => respond('declined')} />
          </View>
        ) : status ? (
          <View style={styles.state}>
            <Icon name={STATE_ICONS[status]} size={T.stateIconSize} color="placeholderGray" />
            <AppText variant="footnote" color="textSecondary">
              {INVITE_STATE_TEXT[status]}
            </AppText>
          </View>
        ) : null}
        </Pop>
      </View>
    </View>
  );

  if (!tripId) return content;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${name}${verb}${trip}. Open the trip`}
      // The row is one VoiceOver stop, so their profile is an action on it
      accessibilityActions={[{ name: 'openProfile', label: `Open ${name}'s profile` }]}
      onAccessibilityAction={(event) => {
        if (event.nativeEvent.actionName === 'openProfile') openActor();
      }}
      onPress={() => onOpenTrip(tripId)}
      style={({ pressed }) => pressed && styles.pressed}>
      {content}
    </Pressable>
  );
}

/** Loading rows for the inbox (NOTIF-03b): an avatar and two lines */
export function NotificationSkeletons() {
  const diameter = Theme.components.avatar.sizes[T.avatarSize].diameter;
  return (
    <View style={styles.skeletons}>
      {[0, 1, 2, 3].map((i) => (
        <View key={i} style={styles.skeletonRow}>
          <Skeleton circle width={diameter} height={diameter} />
          <View style={styles.main}>
            <Skeleton width="80%" />
            <Skeleton width="40%" />
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  // Grows from its left edge, where the text starts
  popOrigin: { alignSelf: 'flex-start', transformOrigin: 'left center' },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.twelve, paddingVertical: Spacing.three },
  main: { flex: 1, minWidth: 0, gap: Spacing.half },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  name: { flex: 1 },
  // 12 under the time to the buttons, 8 to an answered invite's state (NOTIF-02),
  // less the text's own 2 gap
  buttons: { flexDirection: 'row', gap: Spacing.two, marginTop: Spacing.twelve - Spacing.half },
  state: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one, marginTop: Spacing.two - Spacing.half },
  dot: {
    width: T.unreadDotSize,
    height: T.unreadDotSize,
    borderRadius: Radii.full,
    backgroundColor: T.unreadDot,
  },
  pressed: { backgroundColor: Theme.colors.secondary, borderRadius: Radii.md },
  skeletons: { gap: Spacing.four, paddingTop: Spacing.three },
  skeletonRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.twelve },
});

import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import type { TripMemberResponse, TripResponse } from 'shared-types';

import { MAX_TRIP_PEOPLE } from '@/api/collaboration';
import { queryKeys } from '@/api/query-keys';
import { BottomSheet } from '@/components/bottom-sheet';
import { UserRow } from '@/components/content/user-row';
import { leaveTrip } from '@/components/trips/trip-error-state';
import { AppText } from '@/components/ui/app-text';
import { Button } from '@/components/ui/button';
import { LoadError } from '@/components/ui/load-error';
import { Skeleton } from '@/components/ui/skeleton';
import { Spacing } from '@/constants/theme';
import { useCancelInvite, useTripInvites } from '@/hooks/use-trip-invites';
import { useRemoveMember, useTripMembers } from '@/hooks/use-trip-members';
import { useOpenProfile } from '@/hooks/use-open-profile';
import { confirmAction } from '@/lib/confirm';
import { useCurrentUser } from '@/lib/current-user';
import { displayName } from '@/lib/display-name';
import { isTripFull, peopleLabel } from '@/lib/invites';
import { formatDate, toIsoDate } from '@/utils/local-date';

type MembersSheetProps = {
  visible: boolean;
  onClose: () => void;
  trip: Pick<TripResponse, 'id' | 'title'>;
  isOwner: boolean;
};

/**
 * Who's on a trip (#138 COLLAB-4). The owner sees members with Remove,
 * pending invites with Cancel, and Invite people. A collaborator sees the
 * members and Leave trip.
 */
export function MembersSheet({ visible, onClose, trip, isOwner }: MembersSheetProps) {
  const user = useCurrentUser();
  const members = useTripMembers(trip.id);
  const invites = useTripInvites(trip.id, isOwner);
  const remove = useRemoveMember(trip.id);
  const cancel = useCancelInvite(trip.id);

  const queryClient = useQueryClient();
  const openProfile = useOpenProfile();
  // The sheet closes first, so the profile isn't opened under it
  const openPerson = (userId: string) => {
    onClose();
    openProfile(userId);
  };

  // The sheet stays mounted with the trip page, so its lists would otherwise
  // only load once. Someone may have accepted, declined or left since.
  useEffect(() => {
    if (!visible) return;
    void queryClient.invalidateQueries({ queryKey: queryKeys.tripMembers(trip.id), exact: true });
    void queryClient.invalidateQueries({ queryKey: queryKeys.tripInvites(trip.id), exact: true });
  }, [visible, queryClient, trip.id]);

  const people = members.data?.items ?? [];
  const pending = isOwner ? (invites.data?.items ?? []) : [];
  // Until the invites load, the owner doesn't know if there's room
  const invitesReady = !isOwner || invites.data != null;
  const full = isTripFull(people.length, pending.length);

  const confirmRemove = (member: TripMemberResponse) =>
    confirmAction({
      title: `Remove ${displayName(member)}?`,
      message: 'They can still see the trip once it’s published. Places they added stay in the bucket.',
      confirmLabel: 'Remove',
      destructive: true,
      onConfirm: () => remove.mutate(member.id),
    });

  const confirmLeave = () =>
    confirmAction({
      title: 'Leave this trip?',
      message: 'You won’t see it while it’s a draft unless you’re invited again.',
      confirmLabel: 'Leave',
      destructive: true,
      // useRemoveMember marks the trip stale without refetching it
      onConfirm: () =>
        remove.mutate(user.id, {
          onSuccess: () => {
            onClose();
            leaveTrip();
          },
        }),
    });

  const invite = () => {
    onClose();
    router.push({ pathname: '/trips/[id]/invite', params: { id: trip.id } });
  };

  let body;
  if (members.isPending) {
    body = (
      <View style={styles.section}>
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} height={Spacing.fortyEight} />
        ))}
      </View>
    );
  } else if (members.isError) {
    body = <LoadError what="the members" onRetry={() => void members.refetch()} />;
  } else {
    body = (
      <ScrollView style={styles.scroll} contentContainerStyle={styles.section}>
        {people.map((member) => (
          <UserRow
            key={member.id}
            user={member}
            onPress={() => openPerson(member.id)}
            subtitle={member.role === 'owner' ? 'Owner' : `Joined ${formatDate(toIsoDate(new Date(member.joinedAt)))}`}
            action={
              isOwner && member.role === 'collaborator'
                ? { title: 'Remove', variant: 'secondary', onPress: () => confirmRemove(member) }
                : undefined
            }
          />
        ))}

        {isOwner && invites.isError && !invites.data ? (
          <LoadError what="pending invites" onRetry={() => void invites.refetch()} />
        ) : null}

        {pending.length > 0 ? (
          <>
            <AppText variant="subheading">Pending invites</AppText>
            {pending.map((item) => (
              <UserRow
                key={item.id}
                user={item.invitee}
                onPress={() => openPerson(item.invitee.id)}
                subtitle="Invited"
                action={{ title: 'Cancel', variant: 'secondary', onPress: () => cancel.mutate(item.id) }}
              />
            ))}
          </>
        ) : null}
      </ScrollView>
    );
  }

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title="Members"
      subtitle={members.data ? peopleLabel(people.length) : undefined}>
      {body}
      {isOwner ? (
        !invitesReady ? null : full ? (
          <AppText variant="caption" color="textSecondary" style={styles.center}>
            This trip is full ({MAX_TRIP_PEOPLE} people, counting pending invites).
          </AppText>
        ) : (
          <Button title="Invite people" onPress={invite} />
        )
      ) : members.data ? (
        <Button title="Leave trip" variant="secondary" loading={remove.isPending} onPress={confirmLeave} />
      ) : null}
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 0 },
  section: { gap: Spacing.three },
  center: { textAlign: 'center' },
});

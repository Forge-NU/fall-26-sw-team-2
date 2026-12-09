import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import type { SearchPerson } from 'shared-types';

import { MAX_TRIP_PEOPLE } from '@/api/collaboration';
import { ListEmpty } from '@/components/content/list-states';
import { UserRow } from '@/components/content/user-row';
import { tripScreenError } from '@/components/trips/trip-error-state';
import { AppText } from '@/components/ui/app-text';
import { LoadError } from '@/components/ui/load-error';
import { Screen } from '@/components/ui/screen';
import { ScreenHeader } from '@/components/ui/screen-header';
import { SearchField } from '@/components/ui/search-field';
import { Spacing } from '@/constants/theme';
import { useCancelInvite, useInviteSearch, useSendInvite, useTripInvites } from '@/hooks/use-trip-invites';
import { useTripMembers } from '@/hooks/use-trip-members';
import { useCurrentUser } from '@/lib/current-user';
import { inviteRowState, isTripFull, peopleLabel } from '@/lib/invites';

const ROW_TITLE = { invited: 'Invited', member: 'Member' } as const;

// Invite people to a trip (#138 COLLAB-4, on #134 COLLAB-3's endpoints). Owner
// only: search people by name or username and invite them. Each result shows
// Invite, Invited or Member. Pending invites are cancelled from the members
// sheet on the trip page, or here before a search (SHARE-02).
export default function InviteScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const user = useCurrentUser();
  const [query, setQuery] = useState('');

  const members = useTripMembers(id);
  const invites = useTripInvites(id);
  const results = useInviteSearch(id, query);
  const send = useSendInvite(id);
  const cancel = useCancelInvite(id);

  const people = members.data?.items ?? [];
  const pending = invites.data?.items ?? [];
  const full = isTripFull(people.length, pending.length);
  const error = members.error ?? invites.error;

  const personRow = ({ item }: { item: SearchPerson }) => {
    const state = inviteRowState(item.id, user.id, people, pending);
    const sending = send.isPending && send.variables === item.username;
    if (state === 'self') return <UserRow user={item} padded subtitle="You" />;
    if (state !== 'invite') {
      return (
        <UserRow
          user={item}
          padded
          trailingLabel={ROW_TITLE[state]}
          trailingIcon={state === 'invited' ? 'check' : undefined}
        />
      );
    }
    return (
      <UserRow
        user={item}
        padded
        action={{
          title: 'Invite',
          variant: 'primary',
          loading: sending,
          // One invite at a time, so two taps can't race the cap
          disabled: full || (send.isPending && !sending),
          onPress: () => {
            if (item.username) send.mutate(item.username);
          },
        }}
      />
    );
  };

  return (
    <Screen
      loading={members.isPending || invites.isPending}
      {...tripScreenError(members.data && invites.data ? null : error)}
      onRetry={() => {
        void members.refetch();
        void invites.refetch();
      }}
      header={
        <ScreenHeader
          title="Invite people"
          left={{ icon: 'chevron-left', label: 'Back', onPress: () => router.back(), color: 'neutral500' }}
        />
      }>
      <SearchField
        value={query}
        onChangeText={setQuery}
        placeholder="Search by name or username"
        accessibilityLabel="Search people to invite"
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
      />

      {results.active && !full ? null : (
        <AppText variant="footnote" color="textSecondary">
          {full
            ? `This trip is full (${MAX_TRIP_PEOPLE} people). To make room, cancel an invite or remove someone from the members list on the trip page.`
            : `${peopleLabel(people.length)} on this trip${
                pending.length > 0 ? `, ${pending.length} invited` : ''
              }. A trip has up to ${MAX_TRIP_PEOPLE} people, counting pending invites.`}
        </AppText>
      )}

      {results.active ? (
        <FlatList
          data={results.data?.items ?? []}
          keyExtractor={(person) => person.id}
          renderItem={personRow}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.list}
          ListEmptyComponent={
            results.isError ? (
              <LoadError what="search results" onRetry={() => void results.refetch()} style={styles.centered} />
            ) : results.searching ? (
              <ListEmpty list={LOADING} title="" />
            ) : (
              <ListEmpty icon="search-outline" title="No one found" description="Check the spelling, or try their username." />
            )
          }
        />
      ) : pending.length > 0 ? (
        <View style={styles.pending}>
          <AppText variant="headline" accessibilityRole="header">
            Pending invites
          </AppText>
          {pending.map((item) => (
            <UserRow
              key={item.id}
              user={item.invitee}
              padded
              subtitle="Invite pending"
              action={{
                title: 'Cancel',
                variant: 'secondary',
                loading: cancel.isPending && cancel.variables === item.id,
                onPress: () => cancel.mutate(item.id),
              }}
            />
          ))}
        </View>
      ) : null}
    </Screen>
  );
}

// ListEmpty's skeleton rows, for the first search
const LOADING = {
  isPending: true,
  isError: false,
  error: null,
  refetch: () => Promise.reject(new Error('unused')),
  isFetchingNextPage: false,
  isFetchNextPageError: false,
  fetchNextPage: () => Promise.reject(new Error('unused')),
} as const;

const styles = StyleSheet.create({
  list: { flexGrow: 1, gap: Spacing.one, paddingBottom: Spacing.three },
  centered: { alignSelf: 'center' },
  // List section header (22:258): 8 below the title, rows 4 apart
  pending: { gap: Spacing.one },
});

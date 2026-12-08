import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FlatList, StyleSheet, View } from 'react-native';
import type { BlockedUser } from 'shared-types';

import { queryKeys } from '@/api/query-keys';
import { listBlockedUsers, unblockUser } from '@/api/safety';
import { UserRow } from '@/components/content/user-row';
import { BackHeader } from '@/components/profile/back-header';
import { EmptyState } from '@/components/ui/empty-state';
import { LoadError } from '@/components/ui/load-error';
import { Screen } from '@/components/ui/screen';
import { Spacing } from '@/constants/theme';
import { showToast } from '@/lib/toast';

/** Settings › Blocked accounts (#176 SAFE-1, PROF-10e): everyone you blocked, with Unblock. */
export function BlockedAccountsView() {
  const blocked = useQuery({ queryKey: queryKeys.blockedUsers, queryFn: ({ signal }) => listBlockedUsers(signal) });

  return (
    <Screen edges={['top']} flushBottom header={<BackHeader title="Blocked accounts" />}>
      <FlatList
        contentInsetAdjustmentBehavior="automatic"
        data={blocked.data?.items ?? []}
        keyExtractor={(user) => user.id}
        renderItem={({ item }) => <BlockedRow user={item} />}
        ItemSeparatorComponent={Separator}
        ListEmptyComponent={
          blocked.isPending ? undefined : blocked.isError ? (
            <LoadError what="blocked accounts" onRetry={() => void blocked.refetch()} />
          ) : (
            <View style={styles.empty}>
              <EmptyState
                variant="badge"
                icon="people-outline"
                title="No blocked accounts"
                description="People you block show up here. You can unblock them any time."
              />
            </View>
          )
        }
        refreshing={blocked.isRefetching}
        onRefresh={() => void blocked.refetch()}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      />
    </Screen>
  );
}

function BlockedRow({ user }: { user: BlockedUser }) {
  const queryClient = useQueryClient();
  const unblock = useMutation({
    mutationFn: () => unblockUser(user.id),
    onSuccess: async () => {
      showToast({ message: `Unblocked @${user.username}`, variant: 'success' });
      // Their trips, posts and profile can show again everywhere
      await queryClient.invalidateQueries();
    },
    onError: () => showToast({ message: "Couldn't unblock. Try again.", variant: 'error' }),
  });
  return (
    <UserRow
      user={user}
      action={{
        title: 'Unblock',
        variant: 'secondary',
        loading: unblock.isPending,
        onPress: () => unblock.mutate(),
      }}
    />
  );
}

function Separator() {
  return <View style={styles.separator} />;
}

const styles = StyleSheet.create({
  content: { paddingBottom: Spacing.four, flexGrow: 1 },
  // EmptyState has a max width, so center it in the screen
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  separator: { height: Spacing.three },
});

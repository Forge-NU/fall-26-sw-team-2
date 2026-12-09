import { router } from 'expo-router';
import { FlatList, StyleSheet, View } from 'react-native';

import { ListFooter } from '@/components/content/list-states';
import { NotificationRow, NotificationSkeletons } from '@/components/notifications/notification-row';
import { EmptyState } from '@/components/ui/empty-state';
import { EntranceItem } from '@/components/ui/entrance-item';
import { Screen } from '@/components/ui/screen';
import { ScreenHeader } from '@/components/ui/screen-header';
import { Spacing, Theme } from '@/constants/theme';
import { useListEntrance } from '@/hooks/use-list-entrance';
import { useMarkAllReadOnOpen, useNotifications } from '@/hooks/use-notifications';
import { isShownNotification } from '@/lib/notifications';
import { usePullRefresh } from '@/hooks/use-pull-refresh';

// The inbox behind the header's bell (#137 NOTIF-2). Opening it marks
// everything as read (#129 DOC-3).
export default function NotificationsScreen() {
  const list = useNotifications();
  const markAllRead = useMarkAllReadOnOpen(list);
  const rows = list.items.filter(isShownNotification);
  const entrance = useListEntrance(!list.isPending);

  const openTrip = (id: string) => router.push({ pathname: '/trips/[id]', params: { id } });
  const refresh = async () => {
    // Load first, so rows that just arrived still show as unread
    await list.refetch();
    markAllRead();
  };
  const pull = usePullRefresh(refresh);

  return (
    <Screen
      header={
        <ScreenHeader
          title="Notifications"
          left={{
            icon: 'chevron-left',
            label: 'Back',
            onPress: () => (router.canGoBack() ? router.back() : router.replace('/')),
          }}
        />
      }
      loading={list.isPending}
      loadingFallback={<NotificationSkeletons />}
      error={list.data ? null : list.error}
      errorWhat="notifications"
      onRetry={() => void list.refetch()}>
      <FlatList
        data={rows}
        keyExtractor={(item) => item.id}
        renderItem={({ item, index }) => (
          <EntranceItem entrance={entrance} index={index}>
            <NotificationRow notification={item} unread={!item.readAt} onOpenTrip={openTrip} />
          </EntranceItem>
        )}
        ItemSeparatorComponent={Separator}
        // In the list rather than Screen's `empty`, so pull to refresh still works
        ListEmptyComponent={
          <View style={styles.empty}>
            {/* Title only (NOTIF-03a) */}
            <EmptyState icon="notifications-outline" title="No notifications yet" />
          </View>
        }
        ListFooterComponent={<ListFooter list={list} />}
        onEndReached={list.loadMore}
        onEndReachedThreshold={0.5}
        refreshing={pull.refreshing}
        onRefresh={pull.onRefresh}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      />
    </Screen>
  );
}

function Separator() {
  return <View style={styles.separator} />;
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, paddingBottom: Spacing.three },
  empty: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  separator: { height: StyleSheet.hairlineWidth, backgroundColor: Theme.colors.border },
});

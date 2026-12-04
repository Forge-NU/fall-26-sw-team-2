import { useQueryClient } from '@tanstack/react-query';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState, type ReactElement } from 'react';
import {
  Animated,
  FlatList,
  PanResponder,
  Pressable,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import type { SavedPlaceResponse } from 'shared-types';

import { listSavedPlaces } from '@/api/places';
import { ListEmpty, ListFooter } from '@/components/content/list-states';
import { EmptyState } from '@/components/ui/empty-state';
import { AppText } from '@/components/ui/app-text';
import { LocationSave } from '@/components/saved/place-save-provider';
import { Colors, Spacing } from '@/constants/theme';
import { useInfiniteList } from '@/hooks/use-infinite-list';
import { placeSaveActions } from '@/lib/places/actions';
import { placeKeys } from '@/lib/places/save-state';
import { PlaceListTokens as T } from '@/constants/place-list-tokens';

type Props = {
  header?: ReactElement;
  contentContainerStyle?: StyleProp<ViewStyle>;
};
export function SavedPlacesList({ contentContainerStyle }: Props) {
  const client = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);
  const list = useInfiniteList<SavedPlaceResponse>({
    queryKey: placeKeys.saved,
    fetchPage: listSavedPlaces,
  });
  useFocusEffect(
    useCallback(() => {
      void client.invalidateQueries({ queryKey: placeKeys.saved });
    }, [client]),
  );
  const items = [
    ...new Map(list.items.map((item) => [item.location.id, item])).values(),
  ];
  return (
    <FlatList
      contentInsetAdjustmentBehavior="automatic"
      data={items}
      keyExtractor={(item) => item.location.id}
      contentContainerStyle={[contentContainerStyle, styles.list]}
      renderItem={({ item }) => <SavedPlaceRow item={item} />}
      ListEmptyComponent={
        list.isPending || list.isError ? (
          <ListEmpty
            list={list}
            title="No saved places yet"
            errorWhat="your saved places"
          />
        ) : (
          <EmptyState
            variant="badge"
            icon="location-outline"
            title="No saved places yet"
            description="Tap + next to any place and it shows up here."
            style={styles.empty}
          />
        )
      }
      ListFooterComponent={<ListFooter list={list} />}
      onEndReached={list.loadMore}
      onEndReachedThreshold={0.5}
      // Background reconciliation after Remove/Undo must not pull the native
      // refresh control open and change the list's content inset.
      refreshing={refreshing}
      onRefresh={() => {
        setRefreshing(true);
        void list.refetch().finally(() => setRefreshing(false));
      }}
    />
  );
}

function SavedPlaceRow({ item }: { item: SavedPlaceResponse }) {
  const { location } = item;
  const [{ x, pan, settle }] = useState(createPlaceSwipe);
  const remove = () => {
    settle(0);
    void placeSaveActions.personal(location, false, true);
  };
  return (
    <View style={styles.swipe}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Remove ${location.name} from saved`}
        onPress={remove}
        style={styles.remove}>
        <AppText variant="headline" color="onAccent">
          Remove
        </AppText>
      </Pressable>
      <Animated.View
        {...pan.panHandlers}
        style={{ transform: [{ translateX: x }] }}>
        <View style={styles.row}>
          <Pressable
            style={styles.text}
            accessibilityRole="button"
            accessibilityLabel={`Open ${location.name} on map`}
            accessibilityActions={[
              { name: 'remove', label: 'Remove from saved' },
            ]}
            onAccessibilityAction={(event) => {
              if (event.nativeEvent.actionName === 'remove') remove();
            }}
            onPress={() =>
              router.navigate({
                pathname: '/maps',
                params: { placeId: location.id, at: String(Date.now()) },
              })
            }>
            <AppText variant="headline" numberOfLines={1}>
              {location.name}
            </AppText>
            <AppText variant="subhead" color="textSecondary" numberOfLines={1}>
              {[
                (location as typeof location & { area?: string | null }).area,
                location.city,
              ]
                .filter(Boolean)
                .join(', ') ||
                location.address ||
                location.region ||
                ''}
            </AppText>
          </Pressable>
          <LocationSave place={location} />
        </View>
      </Animated.View>
    </View>
  );
}
// The gesture owns mutable offsets outside React's render state.
function createPlaceSwipe() {
  const x = new Animated.Value(0);
  let start = 0;
  let offset = 0;
  const settle = (value: number) => {
    offset = value;
    Animated.spring(x, {
      toValue: value,
      useNativeDriver: false,
      damping: T.damping,
      stiffness: T.stiffness,
    }).start();
  };
  const pan = PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) =>
      Math.abs(g.dx) > T.dragThreshold && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
    onPanResponderGrant: () => {
      start = offset;
    },
    onPanResponderMove: (_, g) =>
      x.setValue(Math.max(-T.removeWidth, Math.min(0, start + g.dx))),
    onPanResponderRelease: (_, g) =>
      settle(start + g.dx < -T.removeWidth / 2 ? -T.removeWidth : 0),
    onPanResponderTerminate: () => settle(0),
  });
  return { x, pan, settle };
}
const styles = StyleSheet.create({
  empty: { alignSelf: 'center', marginTop: Spacing.five },
  list: { gap: 0, paddingTop: Spacing.three },
  swipe: { overflow: 'hidden' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.twelve,
    paddingVertical: Spacing.twelve,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.light.border,
    backgroundColor: Colors.light.background,
  },
  text: { flex: 1, minWidth: 0, gap: Spacing.half },
  remove: {
    position: 'absolute',
    right: 0,
    top: 0,
    bottom: 0,
    width: T.removeWidth,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.light.error,
  },
});

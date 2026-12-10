import { onlineManager, useQueryClient } from '@tanstack/react-query';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState, type ReactElement } from 'react';
import {
  FlatList,
  Pressable,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import type { SavedPlaceResponse } from 'shared-types';

import { listSavedPlaces } from '@/api/places';
import { PlaceAttribution, placeSources } from '@/components/location/place-attribution';
import { ListEmpty, ListFooter } from '@/components/content/list-states';
import { AppText } from '@/components/ui/app-text';
import { LocationSave } from '@/components/saved/place-save-provider';
import { SwipeRow } from '@/components/ui/swipe-row';
import { Colors, Spacing } from '@/constants/theme';
import { useInfiniteList } from '@/hooks/use-infinite-list';
import { openPlaceOnMap } from '@/lib/map/place-on-map';
import { placeSaveActions } from '@/lib/places/actions';
import { placeKeys } from '@/lib/places/save-state';

type Props = {
  header?: ReactElement;
  contentContainerStyle?: StyleProp<ViewStyle>;
};
export function SavedPlacesList({ contentContainerStyle }: Props) {
  const client = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);
  const [focusRefreshing, setFocusRefreshing] = useState(false);
  const list = useInfiniteList<SavedPlaceResponse>({
    queryKey: placeKeys.saved,
    fetchPage: listSavedPlaces,
  });
  useFocusEffect(
    useCallback(() => {
      let active = true;
      const filters = {
        queryKey: placeKeys.saved,
        exact: true,
        stale: true,
        predicate: (query: { state: { status: string } }) => query.state.status === 'success',
      };
      setFocusRefreshing(onlineManager.isOnline() && client.getQueryCache().findAll(filters).length > 0);
      void client.refetchQueries(filters).finally(() => {
        if (active) setFocusRefreshing(false);
      });
      return () => { active = false; };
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
        <ListEmpty
          list={list}
          badge
          icon="location-outline"
          title="No saved places yet"
          description="Tap + next to any place and it shows up here."
          errorWhat="your saved places"
        />
      }
      ListFooterComponent={
        <>
          <ListFooter list={list} />
          <PlaceAttribution sources={placeSources(items.map((item) => item.location))} />
        </>
      }
      onEndReached={list.loadMore}
      onEndReachedThreshold={0.5}
      // Background reconciliation after Remove/Undo must not pull the native
      // refresh control open and change the list's content inset.
      refreshing={refreshing || focusRefreshing}
      onRefresh={() => {
        setRefreshing(true);
        void list.refetch().finally(() => setRefreshing(false));
      }}
    />
  );
}

function SavedPlaceRow({ item }: { item: SavedPlaceResponse }) {
  const { location } = item;
  const remove = () => void placeSaveActions.personal(location, false, true);
  return (
    <SwipeRow onRemove={remove}>
      <View style={styles.row}>
        <Pressable
          style={styles.text}
          accessibilityRole="button"
          accessibilityLabel={`Open ${location.name} on map`}
          accessibilityActions={[{ name: 'remove', label: 'Remove from saved' }]}
          onAccessibilityAction={(event) => {
            if (event.nativeEvent.actionName === 'remove') remove();
          }}
          onPress={() => openPlaceOnMap(location.id)}>
          <AppText variant="headline" numberOfLines={1}>
            {location.name}
          </AppText>
          <AppText variant="subhead" color="textSecondary" numberOfLines={1}>
            {[location.area, location.city].filter(Boolean).join(', ') ||
              location.address ||
              location.region ||
              ''}
          </AppText>
        </Pressable>
        <LocationSave place={location} />
      </View>
    </SwipeRow>
  );
}

const styles = StyleSheet.create({
  // The screen already spaces the list 16 from the tabs (SAVED-03a)
  list: { gap: 0 },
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
});

import type { ReactElement } from 'react';
import { FlatList, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { ListEmpty } from '@/components/content/list-states';
import { Icon } from '@/components/icon';
import { savedPlaces, useSavedPlaces } from '@/components/saved/saved-places';
import { AppText } from '@/components/ui/app-text';
import { IconButton } from '@/components/ui/icon-button';
import { Palette, Radii, Spacing } from '@/constants/theme';
import { placeSubtitle } from '@/lib/map/live-map';

type SavedPlacesListProps = {
  /** Shown above the list, like the Trips and Posts tabs' intro line */
  header?: ReactElement;
  contentContainerStyle?: StyleProp<ViewStyle>;
};

/** Saved places. In memory until the Save a place sheet (#139 PLACE-2) makes them real. */
export function SavedPlacesList({ header, contentContainerStyle }: SavedPlacesListProps) {
  const places = useSavedPlaces();

  return (
    <FlatList
      // Native tabs: clears the tab bar and lets content scroll behind it
      contentInsetAdjustmentBehavior="automatic"
      data={places}
      keyExtractor={(p) => p.id}
      ListHeaderComponent={header}
      contentContainerStyle={contentContainerStyle}
      ListEmptyComponent={
        <ListEmpty
          icon="bookmark-outline"
          title="No saved places yet"
          description="Places you save show up here."
        />
      }
      renderItem={({ item }) => (
        <View style={styles.row}>
          <View style={styles.icon}>
            <Icon name="map-pin" size={Spacing.four} />
          </View>
          <View style={styles.text}>
            <AppText variant="label" numberOfLines={1}>
              {item.name}
            </AppText>
            <AppText variant="caption" color="placeholderGray" numberOfLines={1}>
              {placeSubtitle(item)}
            </AppText>
          </View>
          {item.rating ? (
            <View style={styles.rating}>
              <Icon name="star" size={Spacing.three} color="coral" />
              <AppText variant="label">{item.rating.average.toFixed(1)}</AppText>
            </View>
          ) : null}
          <IconButton
            icon="bookmark"
            selectedIcon="bookmark-filled"
            selected
            accessibilityLabel={`Remove ${item.name} from saved`}
            onPress={() => savedPlaces.remove(item.id)}
          />
        </View>
      )}
    />
  );
}

const styles = StyleSheet.create({
  // Same card as a trip row on a profile
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingVertical: Spacing.two,
    paddingLeft: Spacing.three,
    paddingRight: Spacing.one,
    backgroundColor: Palette.white,
    borderColor: Palette.peach,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Radii.pill,
  },
  icon: {
    width: Spacing.five + Spacing.two,
    height: Spacing.five + Spacing.two,
    borderRadius: Radii.medium,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Palette.neutral100,
  },
  text: { flex: 1, minWidth: 0, gap: Spacing.half },
  rating: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one },
});

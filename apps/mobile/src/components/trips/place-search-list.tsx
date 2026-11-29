import { useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, View } from 'react-native';
import type { LocationResponse, PlaceSuggestion } from 'shared-types';

import { newSearchSessionToken, resolveLocation, retrievePlace } from '@/api/locations';
import { Icon } from '@/components/icon';
import { AppText } from '@/components/ui/app-text';
import { SearchField } from '@/components/ui/search-field';
import { useToast } from '@/components/ui/toast-provider';
import { Spacing, Theme } from '@/constants/theme';
import { IconSizes } from '@/constants/icon-tokens';
import { MIN_PLACE_QUERY, usePlaceSearch } from '@/hooks/use-place-search';
import { TRIP_PLACE_TYPES } from '@/lib/trip-form';

export type PickedTripPlace = { location: LocationResponse; suggestion: PlaceSuggestion };

export type PlaceSearchListProps = {
  onPick: (place: PickedTripPlace) => void;
  autoFocus?: boolean;
};

/**
 * "Where to?" (TRIP-01a): searches cities, regions and countries only, and
 * turns the tapped one into a locations row before handing it back.
 */
export function PlaceSearchList({ onPick, autoFocus = true }: PlaceSearchListProps) {
  const { showToast } = useToast();
  const [query, setQuery] = useState('');
  // One Mapbox search session per list, ended by the retrieve on pick
  const [sessionToken] = useState(newSearchSessionToken);
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const { suggestions, searching, error } = usePlaceSearch(query, sessionToken, TRIP_PLACE_TYPES);
  const typed = query.trim();

  const pick = async (suggestion: PlaceSuggestion) => {
    if (resolvingId) return;
    setResolvingId(suggestion.mapboxId);
    try {
      const resolved = await resolveLocation(await retrievePlace(suggestion.mapboxId, sessionToken));
      if (resolved.kind !== 'mapbox') throw new Error('Not a place');
      onPick({ location: resolved.location, suggestion });
    } catch {
      showToast({ message: "Couldn't pick that place. Try again.", variant: 'error' });
    } finally {
      setResolvingId(null);
    }
  };

  let status: string | null = null;
  if (typed.length > 0 && typed.length < MIN_PLACE_QUERY) status = 'Keep typing to search';
  else if (error) status = "Search isn't working right now. Try again in a moment.";
  else if (!searching && typed.length >= MIN_PLACE_QUERY && suggestions.length === 0) {
    status = 'No cities, regions or countries match that.';
  }

  return (
    <View style={styles.container}>
      <SearchField
        autoFocus={autoFocus}
        value={query}
        onChangeText={setQuery}
        placeholder="Search cities or countries"
        accessibilityLabel="Search cities or countries"
      />
      <FlatList
        data={suggestions}
        keyboardShouldPersistTaps="handled"
        keyExtractor={(item) => item.mapboxId}
        ItemSeparatorComponent={Separator}
        ListFooterComponent={
          searching ? (
            <ActivityIndicator style={styles.status} color={Theme.colors.primary} />
          ) : status ? (
            <AppText variant="subhead" color="textSecondary" style={styles.status}>
              {status}
            </AppText>
          ) : undefined
        }
        renderItem={({ item }) => (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={item.description ? `${item.name}, ${item.description}` : item.name}
            disabled={resolvingId !== null}
            onPress={() => void pick(item)}
            style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
            <Icon name="map-pin" size={IconSizes.row} color="placeholderGray" />
            <View style={styles.rowText}>
              <AppText variant="headline" numberOfLines={1}>
                {item.name}
              </AppText>
              {item.description ? (
                <AppText variant="subhead" color="textSecondary" numberOfLines={1}>
                  {item.description}
                </AppText>
              ) : null}
            </View>
            {resolvingId === item.mapboxId ? <ActivityIndicator color={Theme.colors.primary} /> : null}
          </Pressable>
        )}
      />
    </View>
  );
}

function Separator() {
  return <View style={styles.separator} />;
}

const styles = StyleSheet.create({
  container: { flex: 1, gap: Spacing.two },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.twelve,
    paddingVertical: Spacing.twelve,
  },
  rowText: { flex: 1, minWidth: 0 },
  separator: { height: StyleSheet.hairlineWidth, backgroundColor: Theme.colors.border, marginLeft: Spacing.five },
  pressed: { opacity: 0.6 },
  status: { textAlign: 'center', paddingVertical: Spacing.three },
});

import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Chip } from '@/components/ui/chip';
import { MapTokens } from '@/constants/map-tokens';
import { ShadowTokens } from '@/constants/shadow-tokens';
import { Colors, Radii, Spacing, Typography } from '@/constants/theme';

interface Props {
  value: string;
  onChangeText: (text: string) => void;
  onFocus?: () => void;
  /**
   * The search results' Filters button (#166). Hidden on the idle map, where
   * the category chips under the bar do the filtering (MAP-3 #47).
   */
  filters?: { count: number; open: boolean; onPress: () => void };
}

/** The white search bar floating over the map */
export function SearchBar({ value, onChangeText, onFocus, filters }: Props) {
  return (
    <View style={styles.bar}>
      <View style={styles.field}>
        <Icon name="search" size={MapTokens.searchIconSize} color="neutral500" />
        <TextInput
          style={styles.input}
          value={value}
          onChangeText={onChangeText}
          onFocus={onFocus}
          placeholder="Search"
          accessibilityLabel="Search people, places, trips and posts"
          // The API rejects longer queries (SRCH-3), so Retry could never succeed
          maxLength={200}
          placeholderTextColor={Colors.light.textPlaceholder}
          returnKeyType="search"
          autoCorrect={false}
        />
        {value.length > 0 && (
          <Pressable onPress={() => onChangeText('')} hitSlop={Spacing.twelve} accessibilityLabel="Clear search">
            <Icon name="x" size={MapTokens.searchIconSize} color="neutral500" />
          </Pressable>
        )}
      </View>
      {filters ? (
        <Chip
          label={filters.count ? `Filters · ${filters.count}` : 'Filters'}
          selected={filters.open || filters.count > 0}
          accessibilityState={{ expanded: filters.open }}
          onPress={filters.onPress}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    height: MapTokens.searchBarHeight,
    paddingRight: Spacing.two,
    borderRadius: Radii.lg,
    backgroundColor: Colors.light.background,
    ...ShadowTokens.floating,
  },
  field: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.twelve,
  },
  input: { flex: 1, ...Typography.subhead, color: Colors.light.text, paddingVertical: 0 },
});

import type { ComponentRef, Ref } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { Icon } from '@/components/icon';
import { MapTokens } from '@/constants/map-tokens';
import { ShadowTokens } from '@/constants/shadow-tokens';
import { Colors, Radii, Spacing, Typography } from '@/constants/theme';

interface Props {
  value: string;
  onChangeText: (text: string) => void;
  onFocus?: () => void;
  /** For blurring the field from outside (MAP-4 #95: a new Map button tap) */
  inputRef?: Ref<ComponentRef<typeof TextInput>>;
}

/**
 * The white search bar floating over the map. No Filters button: the idle map
 * filters with the chips under it, and search results with the icon button
 * in the results sheet (MAP-05a).
 */
export function SearchBar({ value, onChangeText, onFocus, inputRef }: Props) {
  return (
    <View style={styles.bar}>
      <View style={styles.field}>
        <Icon name="search" size={MapTokens.searchIconSize} color="neutral500" />
        <TextInput
          ref={inputRef}
          style={styles.input}
          value={value}
          onChangeText={onChangeText}
          onFocus={onFocus}
          // A field that kept its focus (iOS restores it) sends no onFocus, so a tap opens search too
          onPressIn={onFocus}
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
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    height: MapTokens.searchBarHeight,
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

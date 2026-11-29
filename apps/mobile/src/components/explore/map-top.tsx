import type { ComponentRef, ReactNode, Ref } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import type { LocationCategory, MapAudience } from 'shared-types';

import { SearchBar } from '@/components/explore/search-bar';
import { GlassChip } from '@/components/ui/chip';
import { MenuPopover } from '@/components/ui/menu-popover';
import { ChipTokens } from '@/constants/chip-tokens';
import { MapTokens } from '@/constants/map-tokens';
import { Spacing } from '@/constants/theme';
import { AUDIENCE_OPTIONS, audienceLabel, CATEGORY_OPTIONS } from '@/lib/map/live-map';

type Props = {
  top: number;
  query: string;
  onChangeQuery: (text: string) => void;
  onFocusSearch: () => void;
  searchInputRef?: Ref<ComponentRef<typeof TextInput>>;
  /** The chips row. Hidden while searching or with the sheet at full height. */
  showChips: boolean;
  audience: MapAudience;
  /** The Friends ▾ menu. MAP-4 (#95) hides it on one traveler's map. */
  showAudience?: boolean;
  menuOpen: boolean;
  onToggleMenu: () => void;
  onAudience: (audience: MapAudience) => void;
  nearMe: boolean;
  onNearMe: () => void;
  category: LocationCategory | null;
  onCategory: (category: LocationCategory | null) => void;
  /** Under the chips: one traveler's person chip and empty card (MAP-4 #95) */
  below?: ReactNode;
};

/** The floating top of the map (MAP-3 #47): search, then Friends ▾, Near me and the categories */
export function MapTop({
  top,
  query,
  onChangeQuery,
  onFocusSearch,
  searchInputRef,
  showChips,
  audience,
  showAudience = true,
  menuOpen,
  onToggleMenu,
  onAudience,
  nearMe,
  onNearMe,
  category,
  onCategory,
  below,
}: Props) {
  return (
    <>
      {/* Tapping anywhere else closes the menu */}
      {menuOpen && (
        <Pressable style={StyleSheet.absoluteFill} onPress={onToggleMenu} accessibilityLabel="Close menu" />
      )}
      <View style={[styles.header, { paddingTop: top }]} pointerEvents="box-none">
        <View style={styles.gutter}>
          <SearchBar value={query} onChangeText={onChangeQuery} onFocus={onFocusSearch} inputRef={searchInputRef} />
        </View>
        {showChips && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            // Room for the chips' shadow
            style={styles.chipsScroll}
            contentContainerStyle={styles.chips}>
            {showAudience && (
              <GlassChip
                label={audienceLabel(audience)}
                menu
                accessibilityHint="Choose whose places the map shows"
                accessibilityState={{ expanded: menuOpen }}
                onPress={onToggleMenu}
              />
            )}
            <GlassChip label="Near me" nearIcon selected={nearMe} onPress={onNearMe} />
            {CATEGORY_OPTIONS.map((option) => (
              <GlassChip
                key={option.value}
                label={option.label}
                selected={category === option.value}
                // One at a time; tap again to show everything
                onPress={() => onCategory(category === option.value ? null : option.value)}
              />
            ))}
          </ScrollView>
        )}
        {showChips && below ? (
          <View style={styles.below} pointerEvents="box-none">
            {below}
          </View>
        ) : null}
        {showChips && menuOpen && (
          <MenuPopover
            accessibilityLabel="Whose places"
            options={AUDIENCE_OPTIONS}
            value={audience}
            onSelect={onAudience}
            style={[styles.menu, { top: top + MENU_OFFSET }]}
          />
        )}
      </View>
    </>
  );
}

// The menu opens just under the chips
const MENU_OFFSET = MapTokens.searchBarHeight + Spacing.twelve + ChipTokens.height + Spacing.one + Spacing.half;

const styles = StyleSheet.create({
  header: { position: 'absolute', top: 0, left: 0, right: 0 },
  gutter: { paddingHorizontal: Spacing.three },
  // The padding leaves room for the chips' shadow
  chipsScroll: { marginTop: Spacing.two },
  chips: { gap: Spacing.two, paddingHorizontal: Spacing.three, paddingTop: Spacing.one, paddingBottom: Spacing.twelve },
  menu: { position: 'absolute', left: Spacing.three },
  // 8 under the chips (frame 08a); the chips row keeps 12 under it for their shadow
  below: { paddingHorizontal: Spacing.three, marginTop: Spacing.two - Spacing.twelve, gap: Spacing.three },
});

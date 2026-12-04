import { LocationSave } from '@/components/saved/place-save-provider';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { LocationCategory, MapPlacePin } from 'shared-types';

import { Icon, type IconName } from '@/components/icon';
import { AppText } from '@/components/ui/app-text';
import { Avatar } from '@/components/ui/avatar';
import { MapTokens } from '@/constants/map-tokens';
import { ShadowTokens } from '@/constants/shadow-tokens';
import { Colors, Radii, Spacing } from '@/constants/theme';
import { placeSubtitle } from '@/lib/map/live-map';

const CATEGORY_ICON: Record<LocationCategory, IconName> = {
  food: 'utensils',
  hotels: 'bed',
  sightseeing: 'camera',
  activities: 'sparkle',
};

interface AroundProps {
  title: string;
  subtitle: string;
  /** The top places in view, best rated first */
  places: MapPlacePin[];
  /** When nothing is in view. Defaults to suggesting Global. */
  emptyText?: string;
  onSelect: (pin: MapPlacePin) => void;
}

/** "Around Lisbon" card at the bottom of the idle map. Expands to the top places in view. */
export function AroundCard({
  title,
  subtitle,
  places,
  emptyText = 'Nothing logged here yet. Try Global or zoom out.',
  onSelect,
}: AroundProps) {
  const [open, setOpen] = useState(false);

  return (
    <View style={[styles.card, open && styles.cardOpen]}>
      <Pressable
        style={styles.header}
        onPress={() => setOpen((o) => !o)}
        accessibilityRole="button"
        accessibilityLabel={`${title}, ${subtitle}`}
        accessibilityHint={open ? 'Hides the top places' : 'Shows the top places in view'}
        accessibilityState={{ expanded: open }}>
        <View style={styles.icon}>
          <Icon name="users" size={MapTokens.aroundIconGlyph} color="coral500" />
        </View>
        <View style={styles.headerText}>
          <AppText variant="headline">{title}</AppText>
          <AppText variant="subhead" color="textSecondary">
            {subtitle}
          </AppText>
        </View>
        <Icon name={open ? 'chevron-down' : 'chevron-up'} size={MapTokens.aroundChevron} color="neutral500" />
      </Pressable>
      {open && (
        <View style={styles.list}>
          {places.length === 0 ? (
            <AppText variant="subhead" color="textSecondary" style={styles.empty}>
              {emptyText}
            </AppText>
          ) : (
            places.map((pin, index) => (
              <Pressable
                key={pin.location.id}
                accessibilityRole="button"
                onPress={() => onSelect(pin)}
                style={[styles.row, index < places.length - 1 && styles.rowDivider]}>
                <View style={styles.thumb}>
                  <Icon
                    name={pin.location.category ? CATEGORY_ICON[pin.location.category] : 'map-pin'}
                    size={MapTokens.aroundIconGlyph}
                    color="coral600"
                  />
                </View>
                <View style={styles.rowText}>
                  <AppText variant="headline" numberOfLines={1}>
                    {pin.location.name}
                  </AppText>
                  <AppText variant="subhead" color="textSecondary" numberOfLines={1}>
                    {placeSubtitle(pin.location)}
                  </AppText>
                </View>
                <LocationSave place={pin.location} />
              </Pressable>
            ))
          )}
        </View>
      )}
    </View>
  );
}

interface PersonChipProps {
  label: string;
  name: string;
  avatarUrl: string | null;
  onClear: () => void;
}

/** "Showing Maya’s places" at the top of one traveler's map (MAP-4 #95, frame 08a). Its ✕ clears the filter. */
export function PersonFilterChip({ label, name, avatarUrl, onClear }: PersonChipProps) {
  return (
    <View style={styles.personChip}>
      <Avatar name={name} uri={avatarUrl} size="chip" />
      <AppText variant="label" numberOfLines={1} style={styles.personLabel}>
        {label}
      </AppText>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Show everyone’s places"
        hitSlop={Spacing.twelve}
        onPress={onClear}>
        <Icon name="x" size={MapTokens.personChip.clear} color="neutral500" />
      </Pressable>
    </View>
  );
}

/** For someone with no places on the map (MAP-4 #95, frame 08b), in place of the Around card */
export function TravelerEmptyCard({ title, body }: { title: string; body: string }) {
  return (
    <View style={[styles.emptyCard, styles.floatingCard]}>
      <View style={styles.emptyBadge}>
        <Icon name="map-pin" size={MapTokens.emptyGlyph} color="coral500" />
      </View>
      <View style={styles.emptyCopy}>
        <AppText variant="title" accessibilityRole="header" style={styles.centerText}>
          {title}
        </AppText>
        <AppText variant="subhead" color="textSecondary" style={styles.centerText}>
          {body}
        </AppText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  personChip: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    height: MapTokens.personChip.height,
    paddingLeft: Spacing.two,
    paddingRight: Spacing.twelve,
    borderRadius: Radii.full,
    backgroundColor: Colors.light.background,
    ...ShadowTokens.floating,
  },
  personLabel: { flexShrink: 1 },
  floatingCard: {
    borderRadius: Radii.lg,
    backgroundColor: Colors.light.background,
    ...ShadowTokens.floating,
  },
  emptyCard: { alignItems: 'center', gap: Spacing.three, paddingHorizontal: Spacing.four, paddingVertical: Spacing.five },
  emptyBadge: {
    width: MapTokens.emptyBadge,
    height: MapTokens.emptyBadge,
    borderRadius: Radii.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.light.accentSubtle,
  },
  emptyCopy: { alignSelf: 'stretch', gap: Spacing.two },
  centerText: { textAlign: 'center' },
  card: {
    padding: Spacing.three,
    gap: Spacing.twelve,
    borderRadius: Radii.lg,
    backgroundColor: Colors.light.background,
    ...ShadowTokens.floating,
  },
  cardOpen: { paddingBottom: Spacing.one },
  header: { flexDirection: 'row', alignItems: 'center', gap: Spacing.twelve },
  icon: {
    width: MapTokens.aroundIcon,
    height: MapTokens.aroundIcon,
    borderRadius: Radii.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.light.accentSubtle,
  },
  headerText: { flex: 1, gap: Spacing.half },
  list: { paddingTop: Spacing.one, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: Colors.light.border },
  empty: { paddingVertical: Spacing.twelve },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.twelve, paddingVertical: Spacing.twelve },
  rowDivider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: Colors.light.border },
  thumb: {
    width: MapTokens.thumbnail,
    height: MapTokens.thumbnail,
    borderRadius: Radii.sm,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.light.accentSubtle,
  },
  rowText: { flex: 1, minWidth: 0 },
});

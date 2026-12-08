import { useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { PlaceSuggestion } from 'shared-types';

import { resolveLocation } from '@/api/locations';
import { PlaceAttribution } from '@/components/location/place-attribution';
import { Icon } from '@/components/icon';
import { DropPinSheet } from '@/components/location/drop-pin-sheet';
import { AppText } from '@/components/ui/app-text';
import { Button } from '@/components/ui/button';
import { IconButton } from '@/components/ui/icon-button';
import { SearchField } from '@/components/ui/search-field';
import { useToast } from '@/components/ui/toast-provider';
import { MIN_PLACE_QUERY, usePlaceSearch } from '@/hooks/use-place-search';
import { useSearchArea } from '@/hooks/use-search-area';
import { InputTokens } from '@/constants/input-tokens';
import { SheetTokens } from '@/constants/sheet-tokens';
import { MaxContentWidth, Radii, Spacing, Theme } from '@/constants/theme';
import { IconSizes } from '@/constants/icon-tokens';
import {
  CUSTOM_LOCATION_MAX,
  isCustomNameTooLong,
  locationName,
  locationSubtitle,
  type PickedLocation,
} from '@/lib/picked-location';
import type { PinStartTrip } from '@/lib/pin-start';

// The pure parts live in lib/picked-location.ts; re-exported for the callers
export { CUSTOM_LOCATION_MAX, locationName, toLocationFields, type PickedLocation } from '@/lib/picked-location';

export type LocationPickerProps = {
  value: PickedLocation | null;
  onChange: (value: PickedLocation | null) => void;
  label?: string;
  placeholder?: string;
  error?: string;
  // The post's or story's trip. Without location permission, a dropped pin
  // starts at its destination. null for a story without a trip.
  trip?: PinStartTrip | null;
};

// Location field + search sheet, shared by the post composer (#42) and the
// story composer (#24). Searches places near the trip (LOC-4), or takes the typed name as a dropped
// pin (#94 LOC-2) or just a name, then resolves the pick through LOC-1 so the
// value is ready to send. Styled to the REB-5 frames (#162): the field in
// CREATE-02/03/07/08 and the sheet in CREATE-11a.
export function LocationPicker({
  value,
  onChange,
  label = 'Location',
  placeholder = 'Add a place',
  error,
  trip = null,
}: LocationPickerProps) {
  const [open, setOpen] = useState(false);
  const a11yName = label || 'Location';
  const subtitle = value ? locationSubtitle(value) : null;

  return (
    <View style={styles.container}>
      {label ? (
        <AppText variant="footnote" color="textSecondary">
          {label}
        </AppText>
      ) : null}
      {/* Siblings, not nested: a button inside a button breaks on web */}
      <View style={[styles.field, error ? styles.fieldError : null]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={value ? `${a11yName}: ${locationName(value)}. Change` : `${a11yName}: ${placeholder}`}
          onPress={() => setOpen(true)}
          style={styles.fieldMain}>
          <Icon name="map-pin" size={IconSizes.row} color="neutral700" />
          <View style={styles.fieldText}>
            <AppText variant="body" color={value ? 'text' : 'textPlaceholder'} numberOfLines={1}>
              {value ? locationName(value) : placeholder}
            </AppText>
            {subtitle ? (
              <AppText variant="subhead" color="textSecondary" numberOfLines={1}>
                {subtitle}
              </AppText>
            ) : null}
          </View>
          {value ? null : <Icon name="chevron-right" size={IconSizes.accessory} color="neutral700" />}
        </Pressable>
        {value ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Remove location"
            hitSlop={Spacing.two}
            onPress={() => onChange(null)}>
            <Icon name="close-circle" size={IconSizes.row} color="neutral500" />
          </Pressable>
        ) : null}
      </View>
      {error ? (
        <AppText variant="footnote" accessibilityLiveRegion="polite" style={styles.error}>
          {error}
        </AppText>
      ) : null}
      {open ? (
        <LocationSearchSheet
          trip={trip}
          onClose={() => setOpen(false)}
          onPick={(picked) => {
            onChange(picked);
            setOpen(false);
          }}
        />
      ) : null}
    </View>
  );
}

type LocationSearchSheetProps = {
  trip: PinStartTrip | null;
  onPick: (value: PickedLocation) => void;
  onClose: () => void;
};

type Row = { type: 'custom'; name: string } | { type: 'place'; place: PlaceSuggestion };

function LocationSearchSheet({ trip, onPick, onClose }: LocationSearchSheetProps) {
  const { showToast } = useToast();
  const [query, setQuery] = useState('');
  const [resolvingKey, setResolvingKey] = useState<string | null>(null);
  // The name being dropped as a pin, while the pin screen is open
  const [pinName, setPinName] = useState<string | null>(null);
  const searchArea = useSearchArea(trip);
  // Waits for the area, so the first search is already scoped
  const placeQuery = searchArea.ready ? query : '';
  const { suggestions, searching: searchingPlaces, error } = usePlaceSearch(placeQuery, { area: searchArea.area });
  const searching = searchingPlaces || (!searchArea.ready && query.trim().length >= MIN_PLACE_QUERY);

  const typed = query.trim();
  const customTooLong = isCustomNameTooLong(typed);
  const rows: Row[] = [
    ...(typed ? [{ type: 'custom' as const, name: typed }] : []),
    ...suggestions.map((place) => ({ type: 'place' as const, place })),
  ];

  const pick = async (row: Row) => {
    if (resolvingKey) return;
    if (row.type === 'custom' && customTooLong) return;
    const key = row.type === 'custom' ? 'custom' : row.place.placeId;
    setResolvingKey(key);
    try {
      const body =
        row.type === 'custom'
          ? { kind: 'custom' as const, name: row.name }
          : { kind: 'place' as const, placeId: row.place.placeId };
      onPick(await resolveLocation(body));
    } catch {
      showToast({ message: "Couldn't add that place. Try again.", variant: 'error' });
      setResolvingKey(null);
    }
  };

  return (
    <Modal
      visible
      animationType="slide"
      presentationStyle={Platform.OS === 'ios' ? 'pageSheet' : 'fullScreen'}
      onRequestClose={onClose}>
      {/* Inside this modal, so it opens on top of it */}
      {pinName !== null ? (
        <DropPinSheet name={pinName} trip={trip} onPick={onPick} onClose={() => setPinName(null)} />
      ) : null}
      <SafeAreaView edges={Platform.OS === 'ios' ? ['bottom'] : ['top', 'bottom']} style={styles.sheet}>
        <View style={styles.sheetContent}>
          {/* The Bottom sheet shell's title row (CREATE-11a): Title, then the round close */}
          <View style={styles.heading}>
            <AppText variant="title" accessibilityRole="header" style={styles.headingTitle}>
              Add location
            </AppText>
            <IconButton
              icon="x"
              iconSize={SheetTokens.close.glyph}
              color="neutral500"
              accessibilityLabel="Close"
              onPress={onClose}
              // A 32 point bg/subtle circle, with the 44 point tap area kept
              hitSlop={(SheetTokens.close.target - SheetTokens.close.button) / 2}
              style={styles.close}
            />
          </View>
          <SearchField
            autoFocus
            value={query}
            onChangeText={setQuery}
            placeholder="Search places"
            accessibilityLabel="Search places"
          />
          <FlatList
            data={rows}
            keyboardShouldPersistTaps="handled"
            keyExtractor={(row) => (row.type === 'custom' ? 'custom' : row.place.placeId)}
            ItemSeparatorComponent={Separator}
            ListHeaderComponent={
              typed.length > 0 && typed.length < MIN_PLACE_QUERY ? (
                <AppText variant="subhead" color="textSecondary" style={styles.hint}>
                  Keep typing to search places
                </AppText>
              ) : undefined
            }
            ListFooterComponent={
              searching ? (
                <ActivityIndicator style={styles.hint} color={Theme.colors.primary} />
              ) : error ? (
                <AppText variant="subhead" color="textSecondary" style={styles.hint}>
                  Search isn&apos;t working right now. You can still use a custom name.
                </AppText>
              ) : typed.length >= MIN_PLACE_QUERY && suggestions.length === 0 ? (
                <AppText variant="subhead" color="textSecondary" style={styles.hint}>
                  No places found. Use the name you typed instead.
                </AppText>
              ) : suggestions.length > 0 ? (
                <PlaceAttribution />
              ) : undefined
            }
            renderItem={({ item }) => {
              if (item.type === 'custom') {
                return (
                  <CustomRow
                    name={item.name}
                    tooLong={customTooLong}
                    resolving={resolvingKey === 'custom'}
                    busy={resolvingKey !== null}
                    onDropPin={() => setPinName(item.name)}
                    onJustName={() => void pick(item)}
                  />
                );
              }
              const key = item.place.placeId;
              return (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={
                    item.place.description ? `${item.place.name}, ${item.place.description}` : item.place.name
                  }
                  onPress={() => void pick(item)}
                  style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
                  <Icon name="map-pin" size={IconSizes.row} color="placeholderGray" />
                  <View style={styles.rowText}>
                    <AppText variant="headline" numberOfLines={1}>
                      {item.place.name}
                    </AppText>
                    {item.place.description ? (
                      <AppText variant="subhead" color="textSecondary" numberOfLines={1}>
                        {item.place.description}
                      </AppText>
                    ) : null}
                  </View>
                  {resolvingKey === key ? <ActivityIndicator color={Theme.colors.primary} /> : null}
                </Pressable>
              );
            }}
          />
        </View>
      </SafeAreaView>
    </Modal>
  );
}

function Separator() {
  return <View style={styles.separator} />;
}

type CustomRowProps = {
  name: string;
  tooLong: boolean;
  resolving: boolean;
  busy: boolean;
  onDropPin: () => void;
  onJustName: () => void;
};

// The typed name, as a pin (shows on the map) or just a name (doesn't)
function CustomRow({ name, tooLong, resolving, busy, onDropPin, onJustName }: CustomRowProps) {
  return (
    <View style={[styles.row, styles.customRow]}>
      <Icon name="edit" size={IconSizes.row} color="coral500" />
      <View style={styles.rowText}>
        <AppText variant="headline" numberOfLines={1}>
          Use “{name}”
        </AppText>
        <AppText variant="subhead" color="textSecondary">
          {tooLong
            ? `Custom names can be up to ${CUSTOM_LOCATION_MAX} characters`
            : 'Drop a pin to put it on the map, or use just the name.'}
        </AppText>
        {tooLong ? null : (
          <View style={styles.customActions}>
            <Button
              title="Drop a pin"
              size="small"
              variant="primary"
              disabled={busy}
              accessibilityLabel={`Drop a pin for ${name}`}
              onPress={onDropPin}
            />
            <Button
              title="Just the name"
              size="small"
              variant="secondary"
              loading={resolving}
              disabled={busy}
              accessibilityLabel={`Use just the name ${name}`}
              onPress={onJustName}
            />
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { width: '100%', gap: Spacing.two },
  field: {
    minHeight: InputTokens.minHeight + Spacing.two,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.twelve,
    borderWidth: InputTokens.borderWidth,
    borderColor: InputTokens.border,
    borderRadius: InputTokens.borderRadius,
    paddingHorizontal: InputTokens.paddingHorizontal + Spacing.one,
    paddingVertical: Spacing.two,
    backgroundColor: InputTokens.background,
  },
  fieldError: { borderColor: InputTokens.errorBorder, borderWidth: InputTokens.focusedBorderWidth },
  fieldMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.twelve, alignSelf: 'stretch' },
  fieldText: { flex: 1, minWidth: 0 },
  error: { color: InputTokens.errorBorder },
  sheet: { flex: 1, backgroundColor: Theme.colors.background },
  sheetContent: {
    flex: 1,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.three,
    gap: Spacing.three,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.twelve,
    paddingVertical: Spacing.twelve,
  },
  customRow: { alignItems: 'flex-start' },
  rowText: { flex: 1, minWidth: 0, gap: Spacing.half },
  customActions: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two, paddingTop: Spacing.two },
  separator: { height: StyleSheet.hairlineWidth, backgroundColor: Theme.colors.border },
  hint: { paddingVertical: Spacing.three, textAlign: 'center' },
  pressed: { opacity: 0.6 },
  heading: { flexDirection: 'row', alignItems: 'center', gap: Spacing.twelve },
  headingTitle: { flex: 1 },
  close: {
    width: SheetTokens.close.button,
    height: SheetTokens.close.button,
    minWidth: SheetTokens.close.button,
    minHeight: SheetTokens.close.button,
    padding: 0,
    borderRadius: Radii.full,
    backgroundColor: SheetTokens.close.background,
  },
});

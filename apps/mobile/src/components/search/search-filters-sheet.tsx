import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';

import { BottomSheet } from '@/components/bottom-sheet';
import { Icon } from '@/components/icon';
import { RangeCalendar } from '@/components/trips/range-calendar';
import { AppText } from '@/components/ui/app-text';
import { Button } from '@/components/ui/button';
import { MenuPopover } from '@/components/ui/menu-popover';
import { SearchTokens } from '@/constants/search-tokens';
import { Colors, Radii, Spacing } from '@/constants/theme';
import {
  applicableFilters,
  datesLabel,
  minRatingOf,
  RATING_OPTIONS,
  ratingChoice,
  type SearchFilters,
  type SearchTab,
} from '@/lib/search/filters';
import { nextRange } from '@/lib/trip-form';

type Props = {
  visible: boolean;
  onClose: () => void;
  tab: SearchTab;
  value: SearchFilters;
  onChange: (filters: SearchFilters) => void;
  /** Open with the calendar showing, from the Trips scope's Dates button */
  openDates?: boolean;
};

/**
 * Search's Filters sheet (MAP-06a, 06b): Dates and Rating in one inset group,
 * only the rows that apply to the scope. Every pick applies at once; there's
 * no Apply or Reset.
 */
export function SearchFiltersSheet({ visible, onClose, tab, value, onChange, openDates = false }: Props) {
  const { height } = useWindowDimensions();
  const applies = applicableFilters(tab);
  const [datesOpen, setDatesOpen] = useState(openDates);
  const [ratingOpen, setRatingOpen] = useState(false);
  // Each time it opens: the calendar as asked, the menu closed
  const [wasVisible, setWasVisible] = useState(visible);
  if (wasVisible !== visible) {
    setWasVisible(visible);
    if (visible) {
      setDatesOpen(openDates);
      setRatingOpen(false);
    }
  }

  const update = (patch: Partial<SearchFilters>) => onChange({ ...value, ...patch });
  const dates = datesLabel(value);
  const rating = RATING_OPTIONS.find((o) => o.value === ratingChoice(value.minRating));

  return (
    <BottomSheet visible={visible} onClose={onClose} title="Filters" grouped gap={Spacing.twelve}>
      <ScrollView style={{ maxHeight: height * 0.7 }} keyboardShouldPersistTaps="handled">
        <View style={styles.group}>
          {applies.dates && (
            <>
              <Row
                label="Dates"
                value={dates ?? 'Any'}
                on={dates !== null}
                expanded={datesOpen}
                chevron={datesOpen ? 'chevron-down' : 'chevron-right'}
                onPress={() => {
                  setRatingOpen(false);
                  setDatesOpen((open) => !open);
                }}
              />
              {datesOpen && (
                <View style={styles.calendar}>
                  <RangeCalendar
                    startDate={value.from}
                    endDate={value.to}
                    onPressDay={(day) => {
                      const range = nextRange({ startDate: value.from ?? '', endDate: value.to ?? '' }, day);
                      update({ from: range.startDate, to: range.endDate });
                    }}
                  />
                  {dates !== null && (
                    <Button
                      title="Any dates"
                      variant="tertiary"
                      size="small"
                      onPress={() => update({ from: null, to: null })}
                      style={styles.anyDates}
                    />
                  )}
                </View>
              )}
            </>
          )}
          {applies.dates && applies.rating && <View style={styles.divider} />}
          {applies.rating && (
            <Row
              label="Rating"
              value={rating?.value === 'any' ? 'Any' : (rating?.label ?? 'Any')}
              on={value.minRating !== null}
              expanded={ratingOpen}
              chevron="chevron-down"
              onPress={() => setRatingOpen((open) => !open)}
            />
          )}
        </View>
      </ScrollView>
      {ratingOpen && (
        <MenuPopover
          accessibilityLabel="Minimum rating"
          options={RATING_OPTIONS}
          value={ratingChoice(value.minRating)}
          onSelect={(choice) => {
            update({ minRating: minRatingOf(choice) });
            setRatingOpen(false);
          }}
          style={styles.ratingMenu}
        />
      )}
    </BottomSheet>
  );
}

function Row({
  label,
  value,
  on,
  expanded,
  chevron,
  onPress,
}: {
  label: string;
  value: string;
  /** A set filter: the value in coral */
  on: boolean;
  expanded: boolean;
  chevron: 'chevron-down' | 'chevron-right';
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}, ${value}`}
      accessibilityState={{ expanded }}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <AppText variant="body">{label}</AppText>
      <View style={styles.value}>
        <AppText variant="body" color={on ? 'textAccent' : 'textSecondary'}>
          {value}
        </AppText>
        <Icon name={chevron} size={SearchTokens.filterRowChevron} color="neutral500" />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  group: { borderRadius: Radii.md, backgroundColor: Colors.light.background, overflow: 'hidden' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.twelve,
  },
  pressed: { backgroundColor: Colors.light.backgroundElement },
  value: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one },
  calendar: { paddingHorizontal: Spacing.three, paddingBottom: Spacing.three },
  anyDates: { alignSelf: 'center' },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: Colors.light.border, marginLeft: Spacing.three },
  // Under the Rating row's value, at the group's right edge (06b)
  ratingMenu: { alignSelf: 'flex-end', marginTop: -Spacing.one },
});

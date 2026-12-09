import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { TripResponse } from 'shared-types';

import { BottomSheet } from '@/components/bottom-sheet';
import { RangeCalendar } from '@/components/trips/range-calendar';
import { AppText } from '@/components/ui/app-text';
import { Button } from '@/components/ui/button';
import { CalendarTokens } from '@/constants/calendar-tokens';
import { Radii, Spacing } from '@/constants/theme';
import { formatDateRange } from '@/utils/local-date';

type StoryDateSheetProps = {
  visible: boolean;
  /** Only the trip's days can be picked */
  trip: Pick<TripResponse, 'title' | 'startDate' | 'endDate'> | null;
  value: string;
  onConfirm: (date: string) => void;
  onClose: () => void;
};

export function StoryDateSheet(props: StoryDateSheetProps) {
  // Remounts each time it opens so the pending pick starts from the current
  // value, and stays mounted after closing so the sheet can slide away
  const [opens, setOpens] = useState(0);
  const [wasVisible, setWasVisible] = useState(props.visible);
  if (props.visible !== wasVisible) {
    setWasVisible(props.visible);
    if (props.visible) setOpens((count) => count + 1);
  }
  return props.trip ? <StoryDateSheetContent key={opens} {...props} trip={props.trip} /> : null;
}

// "Choose story date" (CREATE-06): the trip's days are soft coral, the picked
// one coral, and every other day is gray and can't be tapped.
function StoryDateSheetContent({
  visible,
  trip,
  value,
  onConfirm,
  onClose,
}: StoryDateSheetProps & { trip: NonNullable<StoryDateSheetProps['trip']> }) {
  const [pending, setPending] = useState(value);

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title="Choose story date"
      subtitle={`${trip.title} · ${formatDateRange(trip.startDate, trip.endDate)}`}>
      <RangeCalendar
        startDate={pending}
        endDate={pending}
        available={{ startDate: trip.startDate, endDate: trip.endDate }}
        onPressDay={setPending}
      />

      <View style={styles.legend}>
        <View style={styles.legendItem}>
          <View style={styles.dot} />
          <AppText variant="footnote" color="textSecondary">
            In trip
          </AppText>
        </View>
        <AppText variant="footnote" color="textSecondary">
          Other dates unavailable
        </AppText>
      </View>

      <Button title="Select date" size="large" filled onPress={() => onConfirm(pending)} style={styles.confirm} />
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  legend: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  dot: {
    width: CalendarTokens.legendDot,
    height: CalendarTokens.legendDot,
    borderRadius: Radii.full,
    backgroundColor: CalendarTokens.betweenBackground,
  },
  confirm: { alignSelf: 'stretch' },
});

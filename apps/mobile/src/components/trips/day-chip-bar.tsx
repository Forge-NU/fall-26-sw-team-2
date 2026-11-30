import { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';

import { Chip } from '@/components/ui/chip';
import { Material } from '@/components/ui/material';
import { Spacing, Theme } from '@/constants/theme';
import { TripPageTokens } from '@/constants/trip-page-tokens';
import { formatWeekdayDate } from '@/utils/local-date';

const T = TripPageTokens.chipBar;

type DayChipBarProps = {
  days: string[];
  /** The day being read */
  current: string | null;
  /** Stuck under the nav bar: frosted, with a hairline (Stuck=Yes) */
  stuck: boolean;
  onSelect: (day: string) => void;
};

/**
 * The trip page's days, "Day 1" to "Day N" (TRIP-02). It sticks under the nav
 * bar, follows the day being read, and keeps that day's chip in view.
 */
export function DayChipBar({ days, current, stuck, onSelect }: DayChipBarProps) {
  const scroll = useRef<ScrollViewInstance>(null);
  const chips = useRef(new Map<string, { x: number; width: number }>());
  const [barWidth, setBarWidth] = useState(0);

  useEffect(() => {
    const chip = current ? chips.current.get(current) : undefined;
    if (!chip || barWidth === 0) return;
    scroll.current?.scrollTo({ x: Math.max(0, chip.x + chip.width / 2 - barWidth / 2), animated: true });
  }, [current, barWidth]);

  const row = (
    <ScrollView
      ref={scroll}
      horizontal
      showsHorizontalScrollIndicator={false}
      onLayout={(event) => setBarWidth(event.nativeEvent.layout.width)}
      contentContainerStyle={styles.chips}>
      {days.map((day, i) => (
        <View
          key={day}
          onLayout={(event) => {
            const { x, width } = event.nativeEvent.layout;
            chips.current.set(day, { x, width });
          }}>
          <Chip
            label={`Day ${i + 1}`}
            accessibilityLabel={`Day ${i + 1}, ${formatWeekdayDate(day)}`}
            accessibilityState={{ selected: day === current }}
            selected={day === current}
            onPress={() => onSelect(day)}
          />
        </View>
      ))}
    </ScrollView>
  );

  // The row's parent never changes, so sticking doesn't remount the chips'
  // ScrollView (which would scroll it back to Day 1). The frosted look is a
  // layer behind it.
  return (
    <View style={[styles.bar, !stuck && styles.plain]}>
      {stuck ? <Material edge="bottom" style={StyleSheet.absoluteFill} /> : null}
      {row}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { height: T.height, paddingTop: T.paddingTop, paddingBottom: T.paddingBottom },
  plain: { backgroundColor: Theme.colors.background },
  chips: { gap: T.gap, paddingHorizontal: Spacing.three },
});

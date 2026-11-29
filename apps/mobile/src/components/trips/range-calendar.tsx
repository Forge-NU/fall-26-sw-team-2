import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AppText } from '@/components/ui/app-text';
import { IconButton } from '@/components/ui/icon-button';
import { CalendarTokens as T } from '@/constants/calendar-tokens';
import { Spacing } from '@/constants/theme';
import { formatDate, formatMonth, isDateWithin, monthGrid, todayLocalIso } from '@/utils/local-date';

const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const WEEKDAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

type Month = { year: number; month: number };

function monthOf(isoDate: string): Month {
  const [year, month] = isoDate.split('-').map(Number);
  return { year, month };
}

function shiftMonth({ year, month }: Month, by: number): Month {
  const index = year * 12 + (month - 1) + by;
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
}

export type RangeCalendarProps = {
  startDate: string | null;
  endDate: string | null;
  onPressDay: (isoDate: string) => void;
  /**
   * Only these days can be tapped (the story date's trip, CREATE-06). They're
   * soft coral; the rest are gray and inert. Leave off to allow any day.
   */
  available?: { startDate: string; endDate: string };
};

/**
 * One month at a time, Monday first, with chevrons to change month. Shows a
 * date range: coral ends, soft coral days between. What a tap does is up to
 * the caller (New trip uses `nextRange`; one day is start = end). Opens on the
 * start date's month, else the first available day's, else this month.
 */
export function RangeCalendar({ startDate, endDate, onPressDay, available }: RangeCalendarProps) {
  const [visible, setVisible] = useState<Month>(() =>
    monthOf(startDate ?? available?.startDate ?? todayLocalIso()),
  );

  return (
    <View style={styles.calendar}>
      <View style={styles.monthRow}>
        <IconButton
          icon="chevron-left"
          accessibilityLabel="Previous month"
          onPress={() => setVisible((m) => shiftMonth(m, -1))}
        />
        <Text style={styles.month} accessibilityRole="header">
          {formatMonth(visible.year, visible.month)}
        </Text>
        <IconButton
          icon="chevron-right"
          accessibilityLabel="Next month"
          onPress={() => setVisible((m) => shiftMonth(m, 1))}
        />
      </View>

      <View style={styles.week}>
        {WEEKDAYS.map((day, i) => (
          <View key={WEEKDAY_NAMES[i]} style={styles.cell} accessibilityLabel={WEEKDAY_NAMES[i]}>
            <Text style={styles.weekday}>{day}</Text>
          </View>
        ))}
      </View>

      {monthGrid(visible.year, visible.month).map((week, w) => (
        <View key={w} style={styles.week}>
          {week.map((day, d) => {
            if (!day) return <View key={d} style={styles.cell} />;
            const isEnd = day === startDate || day === endDate;
            const isBetween = !!startDate && !!endDate && day > startDate && day < endDate;
            const isAvailable = !available || isDateWithin(day, available.startDate, available.endDate);
            const textStyle = isEnd ? styles.endText : isAvailable ? styles.dayText : styles.unavailableText;
            return (
              <Pressable
                key={day}
                accessibilityRole="button"
                accessibilityLabel={formatDate(day)}
                accessibilityState={{ selected: isEnd || isBetween, disabled: !isAvailable }}
                disabled={!isAvailable}
                onPress={() => onPressDay(day)}
                style={({ pressed }) => [
                  styles.cell,
                  styles.day,
                  (isBetween || (available && isAvailable)) && styles.between,
                  isEnd && styles.end,
                  pressed && styles.pressed,
                ]}>
                <Text style={textStyle}>{Number(day.slice(8))}</Text>
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

// The summary under the calendar: "Oct 12 – 18 · 7 days"
export function RangeSummary({ text }: { text: string }) {
  return (
    <AppText variant="headline" style={styles.summary} accessibilityLiveRegion="polite">
      {text}
    </AppText>
  );
}

const styles = StyleSheet.create({
  calendar: { gap: T.rowGap },
  monthRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.one,
  },
  month: { ...T.monthTypography, color: T.dayText },
  week: { flexDirection: 'row', justifyContent: 'space-between', gap: T.dayGap },
  cell: {
    flex: 1,
    height: T.cellSize,
    alignItems: 'center',
    justifyContent: 'center',
  },
  day: { borderRadius: T.dayRadius },
  between: { backgroundColor: T.betweenBackground },
  end: { backgroundColor: T.endBackground },
  pressed: { opacity: 0.7 },
  weekday: { ...T.weekdayTypography, color: T.weekdayText },
  dayText: { ...T.dayTypography, color: T.dayText },
  endText: { ...T.endTypography, color: T.endText },
  unavailableText: { ...T.dayTypography, color: T.unavailableText },
  summary: { textAlign: 'center' },
});

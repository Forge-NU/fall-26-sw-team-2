import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { AppText } from '@/components/ui/app-text';
import { Spacing, Theme } from '@/constants/theme';
import { useGlide } from '@/hooks/use-glide';
import { selection } from '@/lib/haptics';

export type TabBarItem<K extends string> = { key: K; label: string };

export type TabBarProps<K extends string> = {
  items: readonly TabBarItem<K>[];
  value: K;
  onChange: (key: K) => void;
};

// Tabs along the top of a list: the feed's Local / Friends / FYP, Saved's
// Trips / Posts / Places and a profile's Trips / Posts (UI-4 #98). The coral
// underline glides to the new tab with a small overshoot.
export function TabBar<K extends string>({ items, value, onChange }: TabBarProps<K>) {
  const [width, setWidth] = useState(0);
  const index = Math.max(0, items.findIndex((item) => item.key === value));
  const tabWidth = width > 0 ? width / items.length : 0;

  const indicatorStyle = useGlide(index, tabWidth);
  const placed = tabWidth > 0;

  return (
    <View
      style={styles.tabs}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      accessibilityRole="tablist">
      {items.map((item) => {
        const active = item.key === value;
        return (
          <Pressable
            key={item.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => {
              if (active) return;
              selection();
              onChange(item.key);
            }}
            style={styles.tab}>
            <AppText variant="headline" color={active ? 'text' : 'textSecondary'}>
              {item.label}
            </AppText>
            {/* Until the bar is measured the active tab draws its own underline */}
            {active && !placed && <View style={[styles.indicator, styles.inTab]} />}
          </Pressable>
        );
      })}
      {placed ? (
        <Animated.View pointerEvents="none" style={[styles.indicator, { width: tabWidth }, indicatorStyle]} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  tabs: {
    minHeight: Spacing.five + Spacing.three,
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: Theme.colors.border,
    backgroundColor: Theme.colors.background,
  },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  indicator: {
    position: 'absolute',
    left: 0,
    bottom: 0,
    height: Spacing.half,
    backgroundColor: Theme.colors.primary,
  },
  inTab: { right: 0 },
});

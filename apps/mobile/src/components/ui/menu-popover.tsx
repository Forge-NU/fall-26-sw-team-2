import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { Icon } from '@/components/icon';
import { AppText } from '@/components/ui/app-text';
import { MenuTokens } from '@/constants/menu-tokens';
import { Colors, Radii, Spacing } from '@/constants/theme';

export type MenuOption<T extends string> = { value: T; label: string };

type Props<T extends string> = {
  options: MenuOption<T>[];
  value: T;
  onSelect: (value: T) => void;
  /** Where it sits, e.g. under the chip that opened it */
  style?: StyleProp<ViewStyle>;
  accessibilityLabel: string;
};

/**
 * A pull-down list of choices with a check on the current one, like the map's
 * Friends ▾ menu (MAP-3 #47). The screen places it and closes it.
 */
export function MenuPopover<T extends string>({ options, value, onSelect, style, accessibilityLabel }: Props<T>) {
  return (
    <View style={[styles.menu, style]} accessibilityRole="menu" accessibilityLabel={accessibilityLabel}>
      {options.map((option) => {
        const checked = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="menuitem"
            accessibilityState={{ checked }}
            onPress={() => onSelect(option.value)}
            style={({ pressed }) => [styles.item, pressed && styles.pressed]}>
            <View style={styles.check}>{checked ? <Icon name="check" size={MenuTokens.checkSize} /> : null}</View>
            <AppText variant="body">{option.label}</AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  menu: {
    width: MenuTokens.width,
    paddingVertical: MenuTokens.paddingVertical,
    borderRadius: Radii.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.light.border,
    backgroundColor: Colors.light.background,
    ...MenuTokens.shadow,
  },
  item: {
    height: MenuTokens.itemHeight,
    flexDirection: 'row',
    alignItems: 'center',
    gap: MenuTokens.itemGap,
    paddingHorizontal: Spacing.three,
  },
  pressed: { backgroundColor: Colors.light.backgroundElement },
  check: { width: MenuTokens.checkSize, height: MenuTokens.checkSize, alignItems: 'center', justifyContent: 'center' },
});

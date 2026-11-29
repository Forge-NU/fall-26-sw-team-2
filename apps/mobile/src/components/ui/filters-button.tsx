import { StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { AppText } from '@/components/ui/app-text';
import { FiltersButtonTokens as T } from '@/constants/filters-button-tokens';
import { Radii, Spacing } from '@/constants/theme';
import { AnimatedPressable, usePressScale } from './press-scale';

export type FiltersButtonProps = {
  /** How many filters are set. Shows a count badge when more than 0. */
  count?: number;
  /** The filters sheet is open */
  open?: boolean;
  onPress: () => void;
};

/**
 * The icon-only Filters button (MAP-05a). Gray, or coral while the filters
 * sheet is open or any filter is set, with the count on a badge.
 */
export function FiltersButton({ count = 0, open = false, onPress }: FiltersButtonProps) {
  const squish = usePressScale();
  const on = open || count > 0;
  return (
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityLabel={count > 0 ? `Filters, ${count} on` : 'Filters'}
      accessibilityState={{ expanded: open }}
      hitSlop={Spacing.one}
      onPress={onPress}
      onPressIn={squish.pressIn}
      onPressOut={squish.pressOut}
      style={[styles.button, { backgroundColor: on ? T.onBackground : T.background }, squish.animatedStyle]}>
      <Icon name="options" size={T.iconSize} color={on ? T.onIcon : T.icon} />
      {count > 0 ? (
        <View style={styles.badge}>
          <AppText variant="label" color="onAccent" allowFontScaling={false}>
            {count}
          </AppText>
        </View>
      ) : null}
    </AnimatedPressable>
  );
}

const styles = StyleSheet.create({
  button: {
    width: T.size,
    height: T.size,
    borderRadius: Radii.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute',
    top: T.badge.offsetTop,
    left: T.badge.offsetLeft,
    height: T.badge.height,
    minWidth: T.badge.minWidth,
    paddingHorizontal: Spacing.one,
    borderRadius: Radii.full,
    borderWidth: T.badge.borderWidth,
    borderColor: T.badge.border,
    backgroundColor: T.badge.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

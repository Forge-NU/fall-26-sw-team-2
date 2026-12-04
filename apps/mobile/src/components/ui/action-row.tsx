import { StyleSheet, View } from 'react-native';
import { Icon, type IconName } from '@/components/icon';
import { Colors, Radii, Spacing } from '@/constants/theme';
import { ActionRowTokens as T } from '@/constants/action-row-tokens';
import { AppText } from './app-text';
import { AnimatedPressable } from './press-scale';

/** A sheet action with a leading icon tile, as in CREATE-14. */
export function ActionRow({
  title,
  icon,
  onPress,
}: {
  title: string;
  icon: IconName;
  onPress: () => void;
}) {
  return (
    <AnimatedPressable
      accessibilityRole="button"
      onPress={onPress}
      style={styles.row}>
      <View style={styles.tile}>
        <Icon name={icon} size={Spacing.twenty} color="coral500" />
      </View>
      <AppText variant="headline" style={styles.title}>
        {title}
      </AppText>
      <Icon name="chevron-right" size={Spacing.twenty} color="neutral500" />
    </AnimatedPressable>
  );
}
const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: T.height,
    gap: Spacing.twelve,
    paddingVertical: T.verticalPadding,
  },
  tile: {
    width: T.tile,
    height: T.tile,
    borderRadius: Radii.sm,
    backgroundColor: Colors.light.accentSubtle,
    justifyContent: 'center',
    alignItems: 'center',
  },
  title: { flex: 1 },
});

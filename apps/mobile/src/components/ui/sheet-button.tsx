import { StyleSheet, View } from 'react-native';

import type { IconName } from '@/components/icon';
import { AppText } from '@/components/ui/app-text';
import { IconButton } from '@/components/ui/icon-button';
import { SheetTokens } from '@/constants/sheet-tokens';
import { Radii, Spacing } from '@/constants/theme';

const CLOSE = SheetTokens.close;

type SheetButtonProps = {
  icon: IconName;
  accessibilityLabel: string;
  onPress: () => void;
  /** White, for the gray grouped sheet (MAP-06a) */
  onGray?: boolean;
};

/**
 * The Bottom sheet shell's round button: a 32 point bg/subtle circle with an
 * 18 point neutral500 glyph, and the 44 point tap area kept. Close, and Back on
 * a sheet's second step (TRIP-01b).
 */
export function SheetButton({ icon, accessibilityLabel, onPress, onGray = false }: SheetButtonProps) {
  return (
    <IconButton
      icon={icon}
      iconSize={CLOSE.glyph}
      color="neutral500"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      hitSlop={(CLOSE.target - CLOSE.button) / 2}
      style={[styles.button, onGray && styles.onGray]}
    />
  );
}

type SheetTitleRowProps = {
  title: string;
  onClose: () => void;
};

/** A sheet's title row: the Title-size heading, then the round close (CREATE-11a, TRIP-01a) */
export function SheetTitleRow({ title, onClose }: SheetTitleRowProps) {
  return (
    <View style={styles.row}>
      <AppText variant="title" accessibilityRole="header" style={styles.title}>
        {title}
      </AppText>
      <SheetButton icon="x" accessibilityLabel="Close" onPress={onClose} />
    </View>
  );
}

const styles = StyleSheet.create({
  button: {
    width: CLOSE.button,
    height: CLOSE.button,
    minWidth: CLOSE.button,
    minHeight: CLOSE.button,
    padding: 0,
    borderRadius: Radii.full,
    backgroundColor: CLOSE.background,
  },
  onGray: { backgroundColor: SheetTokens.background },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.twelve },
  title: { flex: 1 },
});

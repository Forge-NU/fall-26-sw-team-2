import { Children, Fragment, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { Icon, type IconName } from '@/components/icon';
import { AppText } from '@/components/ui/app-text';
import { ButtonTokens } from '@/constants/button-tokens';
import { IconSizes } from '@/constants/icon-tokens';
import { Radii, Spacing, Theme } from '@/constants/theme';

export type SettingsSectionProps = {
  // The list section header above the group ("Account"). Leave off for a bare group.
  title?: string;
  children: ReactNode;
};

// A group of settings rows on a card, with an optional header above it.
// Rows are split by a divider inset past the icon; the last row has none.
export function SettingsSection({ title, children }: SettingsSectionProps) {
  const rows = Children.toArray(children);
  return (
    <View style={styles.section}>
      {title ? (
        <AppText variant="headline" accessibilityRole="header">
          {title}
        </AppText>
      ) : null}
      <View style={styles.group}>
        {rows.map((row, index) => (
          <Fragment key={index}>
            {index > 0 ? <View style={styles.divider} /> : null}
            {row}
          </Fragment>
        ))}
      </View>
    </View>
  );
}

export type SettingsRowProps = {
  icon: IconName;
  label: string;
  // Gray text before the chevron, like a version number or a count
  value?: string;
  chevron?: boolean;
  // Destructive turns the icon and label red, for rows like Delete account
  tone?: 'default' | 'destructive';
  // Leave off for a row you only read, like Version: no button, no chevron
  onPress?: () => void;
  disabled?: boolean;
  // The row's request is running: dims it, shows a spinner and ignores taps
  busy?: boolean;
};

// One row of a SettingsSection: icon, label, optional value, then a chevron if it opens something
export function SettingsRow({
  icon,
  label,
  value,
  chevron = true,
  tone = 'default',
  onPress,
  disabled = false,
  busy = false,
}: SettingsRowProps) {
  const destructive = tone === 'destructive';
  const inactive = disabled || busy;
  const content = (
    <>
      {/* Same as the other list rows; red600 is feedback/error */}
      <Icon name={icon} size={LEADING_ICON} color={destructive ? 'red600' : 'neutral500'} />
      <AppText variant="body" color={destructive ? 'error' : 'text'} numberOfLines={1} style={styles.label}>
        {label}
      </AppText>
      {value ? (
        <AppText variant="subhead" color="textSecondary" numberOfLines={1}>
          {value}
        </AppText>
      ) : null}
      {busy ? (
        <ActivityIndicator size="small" color={Theme.colors.iconInactive} />
      ) : chevron && onPress ? (
        <Icon name="chevron-right" size={CHEVRON} color="neutral500" />
      ) : null}
    </>
  );

  if (!onPress) {
    return (
      <View
        accessible
        accessibilityLabel={value ? `${label}: ${value}` : label}
        accessibilityState={{ disabled: inactive, busy }}
        // Dims with the rows around it while something runs
        style={[styles.row, inactive && styles.disabled]}>
        {content}
      </View>
    );
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={value ? `${label}: ${value}` : label}
      accessibilityState={{ disabled: inactive, busy }}
      disabled={inactive}
      onPress={onPress}
      style={({ pressed }) => [styles.row, inactive ? styles.disabled : pressed && styles.pressed]}>
      {content}
    </Pressable>
  );
}

// The Settings row (PROF-09a): a 22 point icon/inactive icon, a 20 point
// chevron and 52 point rows, a little larger than other list rows
const LEADING_ICON = IconSizes.action;
const CHEVRON = IconSizes.row;
const ROW_HEIGHT = 52;

const styles = StyleSheet.create({
  section: { gap: Spacing.two },
  group: { borderRadius: Radii.lg, backgroundColor: Theme.colors.card, overflow: 'hidden' },
  row: {
    minHeight: ROW_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.twelve,
    paddingHorizontal: Spacing.three,
  },
  label: { flex: 1 },
  // Starts under the label, past the icon
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: Theme.colors.border,
    marginLeft: Spacing.three + LEADING_ICON + Spacing.twelve,
  },
  pressed: { opacity: 0.6 },
  disabled: { opacity: ButtonTokens.disabledOpacity },
});

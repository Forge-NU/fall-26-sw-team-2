import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';
import { StyleSheet, View, type ViewProps } from 'react-native';

import { AppText } from './app-text';
import { Button, type ButtonProps } from './button';
import { EmptyStateTokens } from '@/constants/empty-state-tokens';

export type EmptyStateProps = ViewProps & {
  title: string;
  description?: string;
  icon?: ComponentProps<typeof Ionicons>['name'];
  action?: ButtonProps;
  /** badge: the icon on a coral circle and a larger title (Figma: Empty state), as in AUTH-08 */
  variant?: 'plain' | 'badge';
};

export function EmptyState({
  title,
  description,
  icon = 'file-tray-outline',
  action,
  variant = 'plain',
  style,
  ...props
}: EmptyStateProps) {
  const badge = variant === 'badge';
  const B = EmptyStateTokens.badge;
  return (
    <View {...props} style={[styles.container, badge && styles.badgeContainer, style]}>
      {badge ? (
        <View style={styles.badge}>
          <Ionicons name={icon} size={B.iconSize} color={B.iconColor} accessible={false} />
        </View>
      ) : (
        <Ionicons
          name={icon}
          size={EmptyStateTokens.iconSize}
          color={EmptyStateTokens.iconColor}
          accessible={false}
        />
      )}
      <View style={[styles.copy, badge && styles.badgeCopy]}>
        <AppText accessibilityRole="header" style={[badge ? B.titleTypography : EmptyStateTokens.titleTypography, styles.text]}>
          {title}
        </AppText>
        {description ? (
          <AppText
            variant={badge ? 'subhead' : undefined}
            color={badge ? 'textSecondary' : undefined}
            style={styles.text}>
            {description}
          </AppText>
        ) : null}
      </View>
      {action ? <View style={!badge && styles.action}><Button {...action} /></View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    maxWidth: EmptyStateTokens.maxWidth,
    paddingHorizontal: EmptyStateTokens.padding,
    paddingVertical: EmptyStateTokens.paddingVertical,
    gap: EmptyStateTokens.gap,
    alignItems: 'center',
  },
  copy: {
    width: '100%',
    maxWidth: EmptyStateTokens.copyMaxWidth,
    gap: EmptyStateTokens.copyGap,
  },
  action: { marginTop: EmptyStateTokens.actionMarginTop },
  text: { textAlign: 'center' },
  badgeContainer: {
    maxWidth: EmptyStateTokens.badge.maxWidth,
    paddingHorizontal: EmptyStateTokens.badge.paddingHorizontal,
    paddingVertical: EmptyStateTokens.badge.paddingVertical,
    gap: EmptyStateTokens.badge.gap,
  },
  badge: {
    width: EmptyStateTokens.badge.size,
    height: EmptyStateTokens.badge.size,
    borderRadius: EmptyStateTokens.badge.borderRadius,
    backgroundColor: EmptyStateTokens.badge.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeCopy: { maxWidth: undefined, gap: EmptyStateTokens.badge.copyGap },
});

import { StyleSheet, Text, View, type ViewProps } from 'react-native';

import { Icon } from '@/components/icon';
import { MessageTokens as T } from '@/constants/message-tokens';

export type MessageProps = ViewProps & {
  type: 'error' | 'success' | 'info';
  text: string;
};

/**
 * An inline message under a form: "We could not sign you in." or "A new code is
 * on its way." Field-level problems go on the field (`Input`'s `error`) instead.
 * `info` states a fact about the screen, like "This bucket is full."
 */
export function Message({ type, text, style, ...props }: MessageProps) {
  const colors = T[type];
  return (
    <View
      {...props}
      accessibilityLiveRegion="polite"
      accessibilityRole={type === 'error' ? 'alert' : undefined}
      style={[styles.container, { backgroundColor: colors.background }, style]}>
      <Icon name={ICONS[type]} size={T.iconSize} color={colors.icon} />
      <Text style={[styles.text, { color: colors.text }]}>{text}</Text>
    </View>
  );
}

const ICONS = { error: 'alert-circle', success: 'circle-check', info: 'info-filled' } as const;

const styles = StyleSheet.create({
  container: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: T.gap,
    paddingHorizontal: T.paddingHorizontal,
    paddingVertical: T.paddingVertical,
    borderRadius: T.borderRadius,
  },
  text: { ...T.typography, flex: 1 },
});

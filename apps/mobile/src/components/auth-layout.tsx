import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/app-text';
import { Screen } from '@/components/ui/screen';
import { ScreenHeader } from '@/components/ui/screen-header';
import { YujiAppIcon } from '@/components/yuji-header';
import { AuthTokens } from '@/constants/auth-tokens';

export type AuthLayoutProps = {
  title: string;
  subtitle?: string;
  /** Shows the nav bar's Back chevron (code, forgot and reset) */
  onBack?: () => void;
  /** Fields, and any message under them */
  form?: ReactNode;
  /** The primary button and the links under it */
  actions?: ReactNode;
};

// The sign-in and onboarding page (AUTH-02 to AUTH-07): the app icon and a
// title, then the form, then the actions.
export function AuthLayout({ title, subtitle, onBack, form, actions }: AuthLayoutProps) {
  return (
    <Screen
      scroll
      keyboardInsets
      header={onBack ? (
        // Pulled up so the app icon sits 4 under the nav bar, as in the frames
        <View style={styles.navHeader}>
          <ScreenHeader left={{ icon: 'chevron-left', label: 'Back', onPress: onBack, color: 'neutral500' }} />
        </View>
      ) : undefined}>
      <View style={[styles.body, !onBack && styles.noHeader]}>
        <View style={styles.header}>
          <YujiAppIcon />
          <View style={styles.heading}>
            <AppText variant="title" accessibilityRole="header" style={styles.center}>{title}</AppText>
            {subtitle ? <AppText variant="subhead" color="textSecondary" style={styles.center}>{subtitle}</AppText> : null}
          </View>
        </View>
        {form ? <View style={styles.form}>{form}</View> : null}
        {actions ? <View style={styles.actions}>{actions}</View> : null}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { gap: AuthTokens.sectionGap },
  noHeader: { marginTop: AuthTokens.topInset },
  navHeader: { marginBottom: AuthTokens.topInsetUnderHeader },
  header: { alignItems: 'center', gap: AuthTokens.headerGap },
  heading: { width: '100%', gap: AuthTokens.headingGap },
  center: { textAlign: 'center' },
  form: { gap: AuthTokens.fieldGap },
  actions: { alignItems: 'center', gap: AuthTokens.actionGap },
});

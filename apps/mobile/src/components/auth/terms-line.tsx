import { StyleSheet } from 'react-native';

import { AppText } from '@/components/ui/app-text';
import { PrivacyUrl, TermsUrl, openInAppBrowser } from '@/lib/app-info';

type TermsLineProps = {
  /** What the person taps to make the account, e.g. "creating an account" */
  action: string;
};

/**
 * LEGAL-2: making an account means agreeing to the Terms of Use and Privacy
 * Policy (App Review guideline 1.2). Both open in the in-app browser, like
 * Settings. Nothing is stored: creating the account is the agreement.
 */
export function TermsLine({ action }: TermsLineProps) {
  return (
    <AppText variant="caption" color="textSecondary" style={styles.line}>
      By {action}, you agree to our{' '}
      <AppText
        variant="caption"
        color="textAccent"
        accessibilityRole="link"
        onPress={() => void openInAppBrowser(TermsUrl)}
        style={styles.link}>
        Terms of Use
      </AppText>{' '}
      and{' '}
      <AppText
        variant="caption"
        color="textAccent"
        accessibilityRole="link"
        onPress={() => void openInAppBrowser(PrivacyUrl)}
        style={styles.link}>
        Privacy Policy
      </AppText>
      .
    </AppText>
  );
}

const styles = StyleSheet.create({
  line: { textAlign: 'center' },
  link: { fontWeight: '600' },
});

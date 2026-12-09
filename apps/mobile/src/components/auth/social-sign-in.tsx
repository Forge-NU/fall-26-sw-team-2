import { useSignInWithApple } from '@clerk/expo/apple';
import { useSSO } from '@clerk/expo/experimental';
import { Ionicons } from '@expo/vector-icons';
import * as AppleAuthentication from 'expo-apple-authentication';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { AppText } from '@/components/ui/app-text';
import { ButtonTokens } from '@/constants/button-tokens';
import { Palette } from '@/constants/palette';
import { Colors, Spacing } from '@/constants/theme';
import { clerkErrorMessage, missingRequirementsMessage } from '@/lib/clerk-error';

// Closes the Google browser session if the app was reopened by its redirect
WebBrowser.maybeCompleteAuthSession();

type Provider = 'apple' | 'google';

type SocialSignInProps = {
  /** Another sign-in is running, so these wait */
  disabled?: boolean;
  /** Clears the screen's message when a provider starts */
  onStart: () => void;
  onError: (message: string) => void;
};

/**
 * ACCT-5: Continue with Apple and Continue with Google, for both signing in
 * and creating an account. Clerk makes the account on first use; AuthGate then
 * sends a new user to onboarding for a username, like an email sign-up.
 * Closing the Apple sheet or the Google browser does nothing.
 */
export function SocialSignIn({ disabled, onStart, onError }: SocialSignInProps) {
  const { startAppleAuthenticationFlow } = useSignInWithApple();
  const { startSSOFlow } = useSSO();
  const [busy, setBusy] = useState<Provider | null>(null);
  // Sign in with Apple needs iOS 13+ and an Apple Account on the device
  const [appleAvailable, setAppleAvailable] = useState(false);

  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    let live = true;
    void AppleAuthentication.isAvailableAsync().then((available) => {
      if (live) setAppleAvailable(available);
    });
    return () => {
      live = false;
    };
  }, []);

  const run = async (provider: Provider, flow: () => Promise<void>) => {
    if (busy || disabled) return;
    setBusy(provider);
    onStart();
    try {
      await flow();
    } catch (cause) {
      const code = (cause as { code?: string })?.code;
      if (code === 'ERR_REQUEST_CANCELED') return;
      // What iOS gives when the person closes the "Sign in to your Apple
      // Account" prompt, or the device has no Apple Account
      if (code === 'ERR_REQUEST_UNKNOWN') {
        onError('Sign in with Apple did not finish. Check you are signed in to an Apple Account in Settings, then try again.');
        return;
      }
      onError(
        clerkErrorMessage(cause, provider === 'apple' ? 'We could not sign you in with Apple.' : 'We could not sign you in with Google.'),
      );
    } finally {
      setBusy(null);
    }
  };

  const continueWithApple = () =>
    run('apple', async () => {
      const { createdSessionId, setActive, signUp } = await startAppleAuthenticationFlow();
      if (createdSessionId && setActive) {
        await setActive({ session: createdSessionId });
        return;
      }
      if (signUp?.status === 'missing_requirements') throw new Error(missingRequirementsMessage(signUp.missingFields));
      // Otherwise the sheet was closed: nothing to say
    });

  const continueWithGoogle = () =>
    run('google', async () => {
      // Activates the session itself when it completes
      const { createdSessionId, authSessionResult, signIn, signUp } = await startSSOFlow({ strategy: 'oauth_google' });
      if (createdSessionId || authSessionResult?.type !== 'success') return; // done, or the browser was closed
      if (signIn?.existingSession) return;
      if (signUp?.status === 'missing_requirements') throw new Error(missingRequirementsMessage(signUp.missingFields));
      throw new Error('The sign-in still needs another step.');
    });

  return (
    <View style={styles.group}>
      <View style={styles.divider} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <View style={styles.rule} />
        <AppText variant="subhead" color="textSecondary">
          or
        </AppText>
        <View style={styles.rule} />
      </View>

      {appleAvailable ? (
        // Apple's own button, so it follows Apple's style rules (black, the Apple logo)
        <View pointerEvents={busy || disabled ? 'none' : 'auto'} style={(busy || disabled) && styles.waiting}>
          <AppleAuthentication.AppleAuthenticationButton
            buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
            buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
            cornerRadius={ButtonTokens.borderRadius}
            style={styles.provider}
            onPress={() => void continueWithApple()}
          />
        </View>
      ) : null}

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Continue with Google"
        accessibilityState={{ disabled: Boolean(busy || disabled), busy: busy === 'google' }}
        disabled={Boolean(busy || disabled)}
        onPress={() => void continueWithGoogle()}
        style={({ pressed }) => [
          styles.provider,
          styles.google,
          pressed && styles.googlePressed,
          (busy || disabled) && busy !== 'google' && styles.waiting,
        ]}>
        {busy === 'google' ? (
          <ActivityIndicator color={Colors.light.text} />
        ) : (
          <>
            <Ionicons name="logo-google" size={18} color={Palette.black} />
            <Text style={[ButtonTokens.sizes.large.typography, styles.googleLabel]}>Continue with Google</Text>
          </>
        )}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: Spacing.twelve, alignSelf: 'stretch' },
  divider: { flexDirection: 'row', alignItems: 'center', gap: Spacing.twelve },
  rule: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: Colors.light.borderStrong },
  provider: { height: ButtonTokens.sizes.large.height, alignSelf: 'stretch' },
  google: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: ButtonTokens.gap,
    borderRadius: ButtonTokens.borderRadius,
    backgroundColor: ButtonTokens.secondary.background,
  },
  googlePressed: { backgroundColor: ButtonTokens.secondary.pressedBackground },
  googleLabel: { color: ButtonTokens.secondary.text },
  waiting: { opacity: ButtonTokens.disabledOpacity },
});

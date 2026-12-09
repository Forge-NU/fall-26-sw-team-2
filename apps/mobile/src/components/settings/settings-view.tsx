import { useIsMutating, useMutation, useQuery } from '@tanstack/react-query';
import { Stack, router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { getErrorMessage } from '@/api/client';
import { deleteMe } from '@/api/profiles';
import { queryKeys } from '@/api/query-keys';
import { listBlockedUsers } from '@/api/safety';
import { Screen } from '@/components/ui/screen';
import { ScreenHeader } from '@/components/ui/screen-header';
import { SettingsRow, SettingsSection } from '@/components/ui/settings-row';
import { Spacing } from '@/constants/theme';
import { PrivacyUrl, TermsUrl, appVersionLabel, openInAppBrowser } from '@/lib/app-info';
import { confirmAction } from '@/lib/confirm';
import { askAppleForDeletionCode } from '@/lib/apple-deletion';
import { useSignOut, useSignedInWithApple } from '@/lib/current-user';
import { showToast } from '@/lib/toast';

// Shared so a Settings screen opened again mid-delete still sees it running
const DeleteAccountKey = ['me', 'delete'];

/** Settings (PROF-09a): your account, About, Sign out and Delete account. */
export function SettingsView() {
  const signOut = useSignOut();
  const signedInWithApple = useSignedInWithApple();

  const signingOut = useMutation({
    // This screen shows its own toasts
    meta: { toast: false },
    mutationFn: signOut,
    // On failure AuthGate reloads the profile and you stay signed in
    onError: () => showToast({ message: "Couldn't sign out. Try again.", variant: 'error' }),
  });

  const deleteAccount = useMutation({
    mutationKey: DeleteAccountKey,
    // This screen shows its own toasts
    meta: { toast: false },
    mutationFn: (appleAuthorizationCode?: string) => deleteMe(appleAuthorizationCode),
    onSuccess: async () => {
      showToast({ message: 'Account deleted', variant: 'success' });
      // Sign out ends the Clerk session and clears the query cache, so AuthGate
      // shows the sign-in screen. The account is already gone, so a failed
      // sign-out mustn't count as a failed delete; AuthGate clears the cache either way.
      await signOut().catch(() => undefined);
    },
    onError: (error) => {
      // The account is untouched, so stay signed in on this screen
      showToast({
        message: getErrorMessage(error, { other: "Couldn't delete your account. Try again." }),
        variant: 'error',
      });
    },
  });
  // Nothing else may run, and you can't leave, while the account is being deleted
  const deleting = useIsMutating({ mutationKey: DeleteAccountKey }) > 0;
  const busy = deleting || signingOut.isPending;
  // How many you've blocked, next to the row (PROF-09a). Shares the Blocked
  // accounts screen's query, so unblocking there updates it.
  const blocked = useQuery({ queryKey: queryKeys.blockedUsers, queryFn: ({ signal }) => listBlockedUsers(signal) });
  const blockedCount = blocked.data?.items.length ?? 0;

  function back() {
    if (router.canGoBack()) router.back();
    else router.navigate('/profile');
  }

  function confirmSignOut() {
    confirmAction({
      title: 'Sign out?',
      message: "You'll need to sign in again to see your trips and posts.",
      confirmLabel: 'Sign out',
      destructive: true,
      onConfirm: () => signingOut.mutate(),
    });
  }

  function confirmDelete() {
    confirmAction({
      title: 'Delete your account?',
      message:
        "Your profile, posts, stories, likes, saves and comments are deleted for good. Trips you own are deleted for everyone on them, including collaborators. You can't undo this." +
        (signedInWithApple ? ' Apple asks you to confirm next, so Yuji can be disconnected from your Apple Account too.' : ''),
      confirmLabel: 'Delete',
      destructive: true,
      // The alert closes on its own; the row shows the request running
      onConfirm: () => (signedInWithApple ? void deleteWithApple() : deleteAccount.mutate(undefined)),
    });
  }

  // #256 ACCT-6: a one-time code from Apple lets the API revoke Yuji's Apple sign-in
  async function deleteWithApple() {
    const apple = await askAppleForDeletionCode();
    if (apple.cancelled) {
      showToast({ message: "Your account wasn't deleted" });
      return;
    }
    deleteAccount.mutate(apple.code);
  }

  return (
    <Screen
      scroll
      // Settings sits under the native tab bar, so the last row has to clear it
      contentInsetAdjustmentBehavior="automatic"
      edges={['top']}
      header={
        <ScreenHeader
          title="Settings"
          left={{ icon: 'chevron-left', label: 'Back', onPress: back, disabled: deleting }}
        />
      }>
      <Stack.Screen options={{ gestureEnabled: !deleting }} />
      <View style={styles.sections}>
        <SettingsSection title="Account">
          {/* Opens Edit profile as a sheet (REB-11 #168) */}
          <SettingsRow
            icon="user-round"
            label="Edit profile"
            disabled={busy}
            onPress={() => router.push('/profile/edit')}
          />
          <SettingsRow
            icon="ban"
            label="Blocked accounts"
            value={blockedCount ? String(blockedCount) : undefined}
            disabled={busy}
            onPress={() => router.push({ pathname: '/profile/blocked' })}
          />
        </SettingsSection>
        <SettingsSection title="About">
          <SettingsRow
            icon="file-text"
            label="Terms of service"
            disabled={busy}
            onPress={() => void openInAppBrowser(TermsUrl)}
          />
          <SettingsRow
            icon="shield-check"
            label="Privacy policy"
            disabled={busy}
            onPress={() => void openInAppBrowser(PrivacyUrl)}
          />
          <SettingsRow icon="info" label="Version" value={appVersionLabel()} disabled={busy} />
        </SettingsSection>
        <SettingsSection>
          <SettingsRow
            icon="log-out"
            label="Sign out"
            chevron={false}
            disabled={deleting}
            busy={signingOut.isPending}
            onPress={confirmSignOut}
          />
        </SettingsSection>
        <SettingsSection>
          <SettingsRow
            icon="trash"
            label="Delete account"
            tone="destructive"
            chevron={false}
            disabled={signingOut.isPending}
            busy={deleting}
            onPress={confirmDelete}
          />
        </SettingsSection>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  // 24 between groups and above the first header (PROF-09a); Screen's own gap adds 16
  sections: { gap: Spacing.four, paddingTop: Spacing.two },
});

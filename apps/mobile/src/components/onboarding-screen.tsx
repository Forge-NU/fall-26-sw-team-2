import { useUser } from '@clerk/expo';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { UserResponse } from 'shared-types';

import { ApiError } from '@/api/client';
import { createMyProfile, getUsernameAvailability } from '@/api/users';
import { AuthLayout } from '@/components/auth-layout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { LoadError } from '@/components/ui/load-error';
import { Message } from '@/components/ui/message';
import { Screen } from '@/components/ui/screen';

// Same rule as the API (and what Clerk accepts, since usernames are used to
// sign in).
const USERNAME_PATTERN = /^[a-zA-Z0-9_]{4,30}$/;

export default function OnboardingScreen({
  onComplete,
  loadFailed = false,
  onRetry,
  onSignOut,
}: {
  onComplete?: (profile: UserResponse) => void;
  /** The profile request failed (not a 404): shows "Couldn't load your profile" */
  loadFailed?: boolean;
  onRetry?: () => void;
  /** So signing up with the wrong account isn't a dead end */
  onSignOut: () => void;
}) {
  const { user } = useUser();
  const [firstName, setFirstName] = useState(user?.firstName ?? '');
  const [lastName, setLastName] = useState(user?.lastName ?? '');
  const [username, setUsername] = useState('');
  const [availability, setAvailability] = useState<'idle' | 'checking' | 'available' | 'taken' | 'unknown'>('idle');
  const [checkedUsername, setCheckedUsername] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const candidate = username.trim();
    if (!USERNAME_PATTERN.test(candidate)) return;
    let cancelled = false;
    const timeout = setTimeout(async () => {
      try {
        const result = await getUsernameAvailability(candidate);
        if (!cancelled) {
          setCheckedUsername(candidate);
          setAvailability(result.available ? 'available' : 'taken');
        }
      } catch {
        // Don't block submitting on a failed check; the server still returns
        // 409 if the name is taken.
        if (!cancelled) {
          setCheckedUsername(candidate);
          setAvailability('unknown');
        }
      }
    }, 350);
    return () => { cancelled = true; clearTimeout(timeout); };
  }, [username]);

  const signOutLink = <Button variant="tertiary" size="small" title="Sign out" onPress={onSignOut} />;

  if (loadFailed) {
    return (
      <Screen>
        <View style={styles.center}>
          <LoadError variant="badge" what="your profile" onRetry={onRetry} style={styles.loadError} />
          {signOutLink}
        </View>
      </Screen>
    );
  }

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const profile = await createMyProfile({
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        username: username.trim().toLowerCase(),
      });
      onComplete?.(profile);
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 409) {
        setCheckedUsername(username.trim());
        setAvailability('taken');
      } else {
        setError('We could not save your profile. Try again.');
      }
    } finally {
      setBusy(false);
    }
  };

  const candidate = username.trim();
  const patternValid = USERNAME_PATTERN.test(candidate);
  const usernameStatus = checkedUsername === candidate ? availability : patternValid ? 'checking' : 'idle';
  const usernameHint = username.length > 0 && !patternValid
    ? '4–30 letters, numbers, or underscores.'
    : usernameStatus === 'checking'
      ? 'Checking availability…'
      : usernameStatus === 'available' ? 'Available' : undefined;
  const valid = firstName.trim().length > 0
    && lastName.trim().length > 0
    && patternValid
    && (usernameStatus === 'available' || usernameStatus === 'unknown');

  return (
    <AuthLayout
      title="Set up your profile"
      form={
        <>
          <Input label="First name" value={firstName} onChangeText={setFirstName} autoCapitalize="words" autoComplete="given-name" />
          <Input label="Last name" value={lastName} onChangeText={setLastName} autoCapitalize="words" autoComplete="family-name" />
          <Input
            label="Username"
            value={username}
            onChangeText={(value) => { setUsername(value.replace(/^@/, '')); setError(null); }}
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="username"
            placeholder="yourname"
            error={usernameStatus === 'taken' ? 'That username is taken.' : undefined}
            hint={usernameHint}
            hintTone={usernameStatus === 'available' ? 'success' : 'default'}
          />
          {error ? <Message type="error" text={error} /> : null}
        </>
      }
      actions={
        <>
          <Button
            variant="primary"
            title="Continue to Yuji"
            onPress={submit}
            loading={busy}
            disabled={!valid}
            style={styles.fullWidth}
          />
          {signOutLink}
        </>
      }
    />
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  // The full width between the gutters, so the title stays on one line (AUTH-08)
  loadError: { maxWidth: '100%' },
  fullWidth: { alignSelf: 'stretch' },
});

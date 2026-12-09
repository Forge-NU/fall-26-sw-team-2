import { useAuth, useClerk, useUser } from '@clerk/expo';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import type { UserResponse } from 'shared-types';

import { ApiError } from '@/api/client';
import { getMockMode } from '@/api/mock';
import { me as mockUser } from '@/api/mock-backend';
import { getMe } from '@/api/users';
import AuthScreen from '@/components/auth-screen';
import OnboardingScreen from '@/components/onboarding-screen';
import { EmptyState } from '@/components/ui/empty-state';
import { Theme } from '@/constants/theme';
import { setAuthTokenGetter } from '@/lib/auth';
import { CurrentUserContext, type CurrentUser } from '@/lib/current-user';
import { queryClient } from '@/lib/query-client';
import { forgetSavedCache, useSavedCache } from '@/lib/query-persist';
import { setSessionUser } from '@/lib/session';

/**
 * Shows its children only once the user is signed in and has a username.
 * With EXPO_PUBLIC_API_MOCKS=all it skips Clerk and signs in as the mock user,
 * so the app runs without an account or the API. Signing out there (or deleting
 * the account) shows a mock signed-out screen instead of the Clerk sign-in.
 */
export const AuthGate = getMockMode() === 'all' ? MockAuthGate : ClerkAuthGate;

function MockAuthGate({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<CurrentUser | null>(() => {
    // Before the first render, so the screens inside see the session
    setSessionUser(mockUser.id);
    return mockUser;
  });
  if (!user) {
    return (
      <View style={styles.center}>
        <EmptyState
          icon="log-out-outline"
          title="Signed out"
          description="Mock mode has no real accounts, so this stands in for the sign-in screen."
          action={{
            title: 'Sign in as mock user',
            onPress: () => {
              setSessionUser(mockUser.id);
              setUser(mockUser);
            },
          }}
        />
      </View>
    );
  }
  // No saved cache here (DATA-1): the mock data, ids included, is made fresh
  // on every launch, so a saved copy would point at trips that don't exist
  return (
    <CurrentUserContext.Provider
      value={{
        user,
        signOut: async () => {
          // Like a real sign-out: nothing cached carries over to the next session
          queryClient.clear();
          setSessionUser(null);
          setUser(null);
        },
        setUser: (updated) => setUser({ ...updated, username: updated.username ?? user.username }),
        signedInWithApple: false,
      }}>
      {children}
    </CurrentUserContext.Provider>
  );
}

function ClerkAuthGate({ children }: { children: ReactNode }) {
  const { isLoaded, isSignedIn, getToken, userId } = useAuth();
  const { signOut } = useClerk();
  const { user: clerkUser } = useUser();
  const signedInWithApple = clerkUser?.externalAccounts.some((account) => account.provider === 'apple') ?? false;
  const [profileState, setProfileState] = useState<{
    userId: string;
    profile: UserResponse | null;
    error: string | null;
  } | null>(null);
  const [retryCount, setRetryCount] = useState(0);

  // Declared before the profile effect so the token getter is in place for its request
  useEffect(() => {
    setAuthTokenGetter(() => getToken());
  }, [getToken]);

  // Whenever the signed-in user changes, however the session ended (Sign out,
  // expired, or the account deleted on another device), nothing of the last
  // account carries over (#184): its cached data and profile are dropped, and
  // the session change hides its drafts and cancels its queued stories. This
  // runs after the render that shows the spinner or sign-in, so no screen that
  // used the old data is still mounted, and it's declared before the profile
  // effect so the clear happens before the new account's profile request.
  const sessionUserId = isLoaded && isSignedIn ? (userId ?? null) : null;
  const lastUserId = useRef<string | null>(null);
  useEffect(() => {
    if (!isLoaded) return;
    setSessionUser(sessionUserId);
    if (sessionUserId === lastUserId.current) return;
    if (lastUserId.current !== null) {
      queryClient.clear();
      // And the copy saved on the phone (DATA-1)
      void forgetSavedCache(lastUserId.current);
      setProfileState(null);
    }
    lastUserId.current = sessionUserId;
  }, [isLoaded, sessionUserId]);

  // The saved cache (DATA-1). Restored alongside the profile request below,
  // after the clear above, and the screens wait for both.
  const cacheRestored = useSavedCache(sessionUserId);

  useEffect(() => {
    if (!isSignedIn || !userId) return;
    let active = true;
    void getMe().then(
      (profile) => { if (active) setProfileState({ userId, profile, error: null }); },
      (error: unknown) => {
        if (!active) return;
        if (error instanceof ApiError && error.status === 404) {
          setProfileState({ userId, profile: null, error: null });
        } else {
          setProfileState({
            userId,
            profile: null,
            error: error instanceof Error ? error.message : 'Could not load your profile.',
          });
        }
      },
    );
    return () => { active = false; };
  }, [isSignedIn, retryCount, userId]);

  const handleSignOut = async () => {
    try {
      await signOut();
    } catch (error) {
      // Still signed in, e.g. offline. Reload the profile so the app comes back
      // instead of waiting on the spinner forever; the caller shows the error.
      setRetryCount((count) => count + 1);
      throw error;
    } finally {
      // Even if Clerk fails, e.g. because a deleted account's session is already
      // gone, don't let the next account see this one's cached trips and posts
      queryClient.clear();
      setProfileState(null);
    }
  };

  // AUTH-01b: the spinner on a plain page while Clerk and the profile load
  if (!isLoaded || (isSignedIn && (!profileState || profileState.userId !== userId || !cacheRestored))) {
    return <View style={styles.center}><ActivityIndicator size="large" color={Theme.colors.iconActive} /></View>;
  }
  if (!isSignedIn) return <AuthScreen />;
  if (!userId || !profileState || profileState.userId !== userId) return null;
  if (profileState.error) {
    return (
      <OnboardingScreen
        loadFailed
        onRetry={() => setRetryCount((count) => count + 1)}
        onSignOut={() => void handleSignOut()}
      />
    );
  }
  const { profile } = profileState;
  if (!profile?.username) {
    return (
      <OnboardingScreen
        onComplete={(created) => setProfileState({ userId, profile: created, error: null })}
        onSignOut={() => void handleSignOut()}
      />
    );
  }

  const user: CurrentUser = { ...profile, username: profile.username };
  return (
    <CurrentUserContext.Provider
      value={{
        user,
        signOut: handleSignOut,
        setUser: (updated) => setProfileState({ userId, profile: updated, error: null }),
        signedInWithApple,
      }}>
      {children}
    </CurrentUserContext.Provider>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: Theme.colors.background },
});

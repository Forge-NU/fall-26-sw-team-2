import { router } from 'expo-router';
import { useCallback } from 'react';

import { useCurrentUser } from '@/lib/current-user';
import { profileRoute } from '@/lib/profile-route';

/**
 * Opens someone's profile from their name or face (PROF-4 #178). Your own
 * switches to My Profile instead of pushing the other-user page.
 */
export function useOpenProfile(): (userId: string) => void {
  const me = useCurrentUser();
  return useCallback(
    (userId: string) => {
      const route = profileRoute(userId, me.id);
      if (route.kind === 'mine') router.navigate(route.href);
      else router.push(route.href);
    },
    [me.id],
  );
}

import { useRef } from 'react';
import { useMutation } from '@tanstack/react-query';

import { captureActionSession, CancelledOnlineAction } from '@/lib/online-actions';
import { followUser, unfollowUser } from '@/api/profiles';
import { cancelFollowQueries, refreshAfterFollow, showFollow } from '@/lib/follow-state';

/** Follows optimistically using the shared cache updates from #189. */
export function useFollow(userId: string) {
  const pending = useRef(false);
  const mutation = useMutation({
    networkMode: 'always', // The endpoint waits for connectivity.
    mutationFn: ({ follow, isActive }: { follow: boolean; isActive: () => boolean }) => {
      if (!isActive()) throw new CancelledOnlineAction();
      return follow ? followUser(userId) : unfollowUser(userId);
    },
    onMutate: async ({ follow, isActive }) => {
      await cancelFollowQueries(userId);
      if (isActive()) showFollow(userId, follow);
    },
    onError: (_error, { follow, isActive }) => {
      if (isActive()) showFollow(userId, !follow);
    },
    onSettled: (_data, _error, { isActive }) => {
      pending.current = false;
      if (isActive()) refreshAfterFollow(userId);
    },
  });
  return {
    toggle: (isFollowing: boolean) => {
      if (pending.current) return;
      pending.current = true;
      mutation.mutate({ follow: !isFollowing, isActive: captureActionSession() });
    },
    isPending: mutation.isPending,
  };
}

import { useMutation } from '@tanstack/react-query';

import { followUser, unfollowUser } from '@/api/profiles';
import { cancelFollowQueries, refreshAfterFollow, showFollow } from '@/lib/follow-state';

/**
 * Follows or unfollows `userId` optimistically: the button, the counts on both
 * profiles, every loaded follow list, people search results and likes lists
 * change at once (lib/follow-state.ts), and change back (with the mutation's
 * error toast) if the request fails.
 */
export function useFollow(userId: string) {
  const mutation = useMutation({
    mutationFn: (follow: boolean) => (follow ? followUser(userId) : unfollowUser(userId)),
    onMutate: async (follow) => {
      await cancelFollowQueries(userId);
      showFollow(userId, follow);
    },
    // Undoing applies the opposite, rather than restoring a snapshot, so a
    // follow on someone else that landed in the meantime isn't rolled back with it
    onError: (_error, follow) => showFollow(userId, !follow),
    onSettled: () => refreshAfterFollow(userId),
  });

  return {
    /** Ignored while a request for this user is still out */
    toggle: (isFollowing: boolean) => {
      if (!mutation.isPending) mutation.mutate(!isFollowing);
    },
    isPending: mutation.isPending,
  };
}

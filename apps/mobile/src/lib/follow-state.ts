import type { InfiniteData, QueryKey } from '@tanstack/react-query';
import type { FollowListUser, FollowStatus, PaginatedResponse, SearchPage, SearchPreview, UserResponse } from 'shared-types';

import { queryKeys } from '@/api/query-keys';
import { isLikesKey, withLikerFollowing } from '@/lib/engagement-cache';
import { adjustCount, setFollowingInPages, setFollowingInPreview, setFollowingInSearch } from '@/lib/follow-cache';
import { queryClient } from '@/lib/query-client';

// Every follow button reads from here (#189): a profile, a follow list, people
// search (all through useFollow) and a post's likes list (toggleFollow in
// lib/engagement.ts). Both paths call these, so a follow shows the same
// everywhere, whichever screen it was made on.

type FollowPages = InfiniteData<PaginatedResponse<FollowListUser>>;

const isFollowList = (key: QueryKey) => key[0] === 'users' && (key[2] === 'followers' || key[2] === 'following');

/**
 * Sets every cached follow button and count as if `follow` had happened.
 * Safe to call again with the same value, or with the opposite to undo: the
 * profile counts move only when the cached follow status actually flips, and
 * the lists only change rows that aren't already in that state.
 */
export function showFollow(userId: string, follow: boolean) {
  const status = queryClient.getQueryData<FollowStatus>(queryKeys.followStatus(userId));
  if (status && status.isFollowing !== follow) {
    const delta = follow ? 1 : -1;
    queryClient.setQueryData<FollowStatus>(queryKeys.followStatus(userId), { isFollowing: follow });
    queryClient.setQueryData<UserResponse>(queryKeys.profile(userId), (profile) =>
      adjustCount(profile, 'followerCount', delta),
    );
    queryClient.setQueryData<UserResponse>(queryKeys.myProfile, (me) => adjustCount(me, 'followingCount', delta));
  }
  queryClient.setQueriesData<FollowPages>({ predicate: (query) => isFollowList(query.queryKey) }, (data) =>
    setFollowingInPages(data, userId, follow),
  );
  // People search on the Map tab (SRCH-2)
  queryClient.setQueriesData<InfiniteData<SearchPage<'people'>>>({ queryKey: queryKeys.searchPeople }, (data) =>
    setFollowingInSearch(data, userId, follow),
  );
  queryClient.setQueriesData<SearchPreview>({ queryKey: queryKeys.searchPreview }, (data) =>
    setFollowingInPreview(data, userId, follow),
  );
  // Likes lists
  for (const query of queryClient.getQueryCache().findAll({ predicate: (q) => isLikesKey(q.queryKey) })) {
    const data = query.state.data;
    const next = withLikerFollowing(data, userId, follow);
    if (next !== data) queryClient.setQueryData(query.queryKey, next);
  }
}

/** Stops refetches that started before the follow from overwriting it. */
export async function cancelFollowQueries(userId: string) {
  await Promise.all([
    ...[queryKeys.followStatus(userId), queryKeys.profile(userId), queryKeys.myProfile].map((queryKey) =>
      queryClient.cancelQueries({ queryKey, exact: true }),
    ),
    queryClient.cancelQueries({ predicate: (query) => isFollowList(query.queryKey) }),
    // People searches aren't cancelled: one cut off mid-typing wouldn't run again.
    // A response that started before this follow is corrected by refreshAfterFollow.
  ]);
}

/** Once the server has answered, refetches what the follow changed. */
export function refreshAfterFollow(userId: string) {
  for (const queryKey of [queryKeys.followStatus(userId), queryKeys.profile(userId), queryKeys.myProfile]) {
    void queryClient.invalidateQueries({ queryKey, exact: true });
  }
  // Refetched next time a list opens, so the row you just tapped doesn't vanish
  void queryClient.invalidateQueries({
    predicate: (query) => isFollowList(query.queryKey) || isLikesKey(query.queryKey),
    refetchType: 'none',
  });
  // The search on screen refetches (a follow doesn't remove anyone from it); older ones on next use
  void queryClient.invalidateQueries({ queryKey: queryKeys.searchPeople });
  void queryClient.invalidateQueries({ queryKey: queryKeys.searchPreview });
  // The Friends feed is the trips of who you follow (#27 FEED-2), so it
  // gains or loses this person's trips. It refetches in the background
  // while the feed tab is loaded, so it's current when you go back to it.
  void queryClient.invalidateQueries({ queryKey: queryKeys.feeds });
  // The stories row above the feed is from who you follow too
  void queryClient.invalidateQueries({ queryKey: queryKeys.storiesFeed });
}

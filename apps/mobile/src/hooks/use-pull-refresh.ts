import { useCallback, useState } from 'react';

/**
 * Pull to refresh whose spinner shows only while the user's own pull is
 * loading. A background refresh (coming back to the app, or data restored
 * from the phone on launch, DATA-1) updates the list quietly instead of
 * pulling the control open. Pass the result to RefreshControl or a list's
 * `refreshing` / `onRefresh`.
 */
export function usePullRefresh(refresh: () => Promise<unknown> | void) {
  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = useCallback(() => {
    setRefreshing(true);
    void Promise.resolve(refresh()).finally(() => setRefreshing(false));
  }, [refresh]);
  return { refreshing, onRefresh };
}

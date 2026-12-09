import AsyncStorage from '@react-native-async-storage/async-storage';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import { defaultShouldDehydrateQuery } from '@tanstack/react-query';
import {
  persistQueryClientRestore,
  persistQueryClientSubscribe,
  type PersistedClient,
} from '@tanstack/react-query-persist-client';
import Constants from 'expo-constants';
import { useEffect, useState } from 'react';

import { queryClient } from '@/lib/query-client';
import {
  CACHE_MAX_AGE,
  cacheBuster,
  cacheStorageKey,
  shouldSaveQueryKey,
  trimForStorage,
} from '@/lib/query-persist-rules';

// The query cache saved on the phone, per account (DATA-1): a cold start
// shows the last feed, profile, Saved and notifications at once, and they
// refresh behind it. See query-persist-rules.ts for what's kept.

const buster = cacheBuster(Constants.expoConfig?.version);

// Accounts whose cache was just deleted. Saves are throttled, so one queued
// before sign-out could land after the delete; this drops it.
const forgotten = new Set<string>();
const storage = {
  getItem: (key: string) => AsyncStorage.getItem(key),
  setItem: async (key: string, value: string) => {
    if (!forgotten.has(key)) await AsyncStorage.setItem(key, value);
  },
  removeItem: (key: string) => AsyncStorage.removeItem(key),
};

function persisterFor(userId: string) {
  return createAsyncStoragePersister({
    storage,
    key: cacheStorageKey(userId),
    // Saves at most once a second, however many queries change
    throttleTime: 1000,
    serialize: (client: PersistedClient) =>
      JSON.stringify({
        ...client,
        clientState: { ...client.clientState, queries: trimForStorage(client.clientState.queries) },
      }),
  });
}

/** Deletes one account's saved cache, e.g. once it signs out. */
export async function forgetSavedCache(userId: string): Promise<void> {
  forgotten.add(cacheStorageKey(userId));
  await AsyncStorage.removeItem(cacheStorageKey(userId)).catch(() => {
    /* Nothing saved, or storage unavailable: nothing to forget */
  });
}

/**
 * Restores `userId`'s saved cache into the query client, then keeps saving it
 * as queries change. Returns whether the restore is done, so the app can wait
 * for it before showing screens (it runs alongside the profile request, so
 * it adds no wait of its own). Null while signed out.
 */
export function useSavedCache(userId: string | null): boolean {
  const [restoredFor, setRestoredFor] = useState<string | null>(null);

  useEffect(() => {
    if (!userId) return;
    let active = true;
    let unsubscribe: (() => void) | undefined;
    // Signing back in saves again
    forgotten.delete(cacheStorageKey(userId));
    const persister = persisterFor(userId);
    void persistQueryClientRestore({
      queryClient,
      persister,
      maxAge: CACHE_MAX_AGE,
      buster,
      // Restored queries outlive the default 5 minutes unused, so a trip
      // saved last time is still there when you open it
      hydrateOptions: { defaultOptions: { queries: { gcTime: CACHE_MAX_AGE } } },
    })
      .catch(() => {
        /* A broken save is dropped by the restore; start fresh */
      })
      .finally(() => {
        if (!active) return;
        unsubscribe = persistQueryClientSubscribe({
          queryClient,
          persister,
          buster,
          dehydrateOptions: {
            shouldDehydrateQuery: (query) =>
              defaultShouldDehydrateQuery(query) && shouldSaveQueryKey(query.queryKey, userId),
          },
        });
        setRestoredFor(userId);
      });
    return () => {
      active = false;
      unsubscribe?.();
    };
  }, [userId]);

  return userId !== null && restoredFor === userId;
}

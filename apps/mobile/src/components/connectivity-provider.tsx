import NetInfo from '@react-native-community/netinfo';
import { onlineManager } from '@tanstack/react-query';
import { createContext, useContext, useEffect, useSyncExternalStore, type ReactNode } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets, type EdgeInsets } from 'react-native-safe-area-context';
import { OfflineBanner } from '@/components/ui/offline-banner';
import { Colors } from '@/constants/theme';
import { setConnectionProbe } from '@/lib/online-actions';
import { isNetworkOnline } from '@/lib/network-state';

// The window's own insets, measured outside the nested provider below. While
// offline the nested provider starts under the banner, so its top inset is 0.
// Full-screen modals cover the banner and the status bar, so they need these.
const WindowInsetsContext = createContext<EdgeInsets | null>(null);

export function useWindowInsets(): EdgeInsets {
  const local = useSafeAreaInsets();
  return useContext(WindowInsetsContext) ?? local;
}

const subscribe = (notify: () => void) => onlineManager.subscribe(notify);
const snapshot = () => onlineManager.isOnline();
const serverSnapshot = () => true;

export function ConnectivityProvider({ children }: { children: ReactNode }) {
  const online = useSyncExternalStore(subscribe, snapshot, serverSnapshot);
  const insets = useSafeAreaInsets();
  useEffect(() => {
    let active = true;
    const removeProbe = setConnectionProbe(async () => isNetworkOnline(await NetInfo.refresh()));
    onlineManager.setEventListener(setOnline => {
      let eventReceived = false;
      const unsubscribe = NetInfo.addEventListener(state => {
        if (!active) return;
        eventReceived = true;
        setOnline(isNetworkOnline(state));
      });
      void NetInfo.fetch().then(state => {
        if (active && !eventReceived) setOnline(isNetworkOnline(state));
      }).catch(() => { /* Unknown connectivity is not a confirmed outage. */ });
      return unsubscribe;
    });
    // iOS may miss connectivity changes made while the app was in Settings.
    const appState = AppState.addEventListener('change', state => {
      if (state === 'active') void NetInfo.refresh().catch(() => {});
    });
    return () => {
      active = false;
      removeProbe();
      appState.remove();
      onlineManager.setEventListener(() => () => {});
    };
  }, []);
  return (
    <WindowInsetsContext.Provider value={insets}>
    <View style={styles.root}>
      {!online && <View style={[styles.safeTop, { paddingTop: insets.top }]}><OfflineBanner /></View>}
      {/* Measure the navigator's own bounds after the banner has taken the
          status-bar inset. Screens must not add that inset a second time.
          Keep this provider mounted when online so navigation isn't reset. */}
      <SafeAreaProvider style={styles.content}>{children}</SafeAreaProvider>
    </View>
    </WindowInsetsContext.Provider>
  );
}
const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { flex: 1 },
  safeTop: { backgroundColor: Colors.light.backgroundElement },
});

import type { ReactNode } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View, type ScrollViewProps } from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';

import { EmptyState, type EmptyStateProps } from '@/components/ui/empty-state';
import { LoadError, type LoadErrorProps } from '@/components/ui/load-error';
import { Skeleton } from '@/components/ui/skeleton';
import { MaxContentWidth, Spacing, Theme } from '@/constants/theme';

export type ScreenProps = {
  children?: ReactNode;
  // Stays put above the content, even when it scrolls. Usually a ScreenHeader.
  header?: ReactNode;
  // Wrap the content in a ScrollView. Leave off for screens with their own FlatList.
  scroll?: boolean;
  // With `scroll`: "automatic" on screens under the native tab bar, so the
  // content clears it (see BottomTabInset in constants/theme.ts)
  contentInsetAdjustmentBehavior?: ScrollViewProps['contentInsetAdjustmentBehavior'];
  edges?: Edge[];
  // Turn off the 16px side gutters for screens whose rows run edge to edge,
  // like the feed's tab bar and stories bar. Those rows pad themselves.
  gutters?: boolean;
  // No bottom padding, for content that runs to the bottom edge under its own
  // bar, like the trip page's footer. Pair with edges={['top']}.
  flushBottom?: boolean;
  // With `scroll`: on iOS, inset the content above the keyboard, for forms that
  // don't wrap Screen in their own KeyboardAvoidingView (sign in, profile setup)
  keyboardInsets?: boolean;
  // With `scroll`: pull to refresh runs `onRefresh`, with a spinner while `refreshing`
  refreshing?: boolean;
  onRefresh?: () => void;
  // Shows `loadingFallback`, or a few skeleton rows
  loading?: boolean;
  loadingFallback?: ReactNode;
  // Anything but null/undefined shows the error state, with Try again if `onRetry` is set.
  // Pass null once there's data (`error={query.data ? null : query.error}`), so a failed
  // refresh doesn't hide what already loaded.
  error?: unknown;
  onRetry?: () => void;
  // Finishes the default error's "Couldn't load …", e.g. "this trip"
  errorWhat?: string;
  // Replaces parts of the error state, e.g. "Trip not found" for a 404
  errorState?: Partial<EmptyStateProps>;
  // Without `errorState`: the LoadError's look, e.g. the badge (TRIP-11b)
  loadError?: Pick<LoadErrorProps, 'variant' | 'icon'>;
  // Shown instead of the content when set, e.g. `empty={trips.length === 0 && { title: 'No trips yet' }}`
  empty?: EmptyStateProps | false | null;
};

// Standard page: safe area, warm background, 16px gutters, an optional header,
// and loading, error and empty states. In that order: loading wins over error,
// error over empty, and the children only show when none of them apply.
export function Screen({
  children,
  header,
  scroll = false,
  contentInsetAdjustmentBehavior,
  edges = ['top', 'bottom'],
  gutters = true,
  flushBottom = false,
  keyboardInsets = false,
  refreshing = false,
  onRefresh,
  loading = false,
  loadingFallback,
  error,
  onRetry,
  errorWhat,
  errorState,
  loadError,
  empty,
}: ScreenProps) {
  let body: ReactNode;
  if (loading) {
    body = (
      <View accessibilityLabel="Loading" accessibilityState={{ busy: true }} style={styles.loading}>
        {loadingFallback ?? <DefaultLoading />}
      </View>
    );
  } else if (error != null) {
    body = (
      <View style={styles.center}>
        {errorState ? (
          <EmptyState
            icon="cloud-offline-outline"
            title={`Couldn't load ${errorWhat ?? 'this'}`}
            action={onRetry ? { title: 'Try again', variant: 'secondary', onPress: onRetry } : undefined}
            {...errorState}
          />
        ) : (
          <LoadError what={errorWhat} onRetry={onRetry} {...loadError} />
        )}
      </View>
    );
  } else if (empty) {
    body = (
      <View style={styles.center}>
        <EmptyState {...empty} />
      </View>
    );
  } else if (scroll) {
    body = (
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        contentInsetAdjustmentBehavior={contentInsetAdjustmentBehavior}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets={keyboardInsets}
        refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} /> : undefined}
        showsVerticalScrollIndicator={false}>
        {children}
      </ScrollView>
    );
  } else {
    body = <View style={styles.body}>{children}</View>;
  }

  return (
    <SafeAreaView edges={edges} style={styles.safeArea}>
      <View style={[styles.content, !gutters && styles.flush, flushBottom && styles.flushBottom]}>
        {header}
        {body}
      </View>
    </SafeAreaView>
  );
}

function DefaultLoading() {
  return (
    <>
      <Skeleton height={28} width="60%" />
      <Skeleton height={140} />
      <Skeleton height={44} />
      <Skeleton height={44} />
    </>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Theme.colors.background },
  content: {
    flex: 1,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.two,
    paddingBottom: Spacing.three,
    gap: Spacing.three,
  },
  flush: { paddingHorizontal: 0 },
  flushBottom: { paddingBottom: 0 },
  body: { flex: 1, gap: Spacing.three },
  scroll: { flex: 1 },
  scrollContent: { flexGrow: 1, gap: Spacing.three, paddingBottom: Spacing.three },
  loading: { gap: Spacing.three },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
});

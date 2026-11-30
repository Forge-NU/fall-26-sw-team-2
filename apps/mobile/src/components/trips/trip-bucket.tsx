import type { ReactNode } from 'react';
import { RefreshControl, ScrollView, StyleSheet } from 'react-native';

import { EmptyState } from '@/components/ui/empty-state';
import { Spacing } from '@/constants/theme';

type TripBucketProps = {
  /** The trip header, which scrolls with the list */
  header: ReactNode;
  /** Room for the footer (or the home indicator) under the last row */
  bottomInset: number;
  refreshing: boolean;
  onRefresh: () => void;
};

/**
 * The Bucket side of the trip page, for people on the trip. For now it's the
 * empty bucket (SHARE-09c): #140 BUCKET-2 replaces the body with the trip's
 * places, as a FlatList with `ListHeaderComponent={header}`.
 */
export function TripBucket({ header, bottomInset, refreshing, onRefresh }: TripBucketProps) {
  return (
    <ScrollView
      style={styles.flex}
      contentContainerStyle={{ paddingBottom: bottomInset }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}>
      {header}
      <EmptyState
        icon="bookmark-outline"
        title="No places yet"
        description="Only people on this trip can see the bucket."
        style={styles.empty}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  empty: { alignSelf: 'center', marginTop: Spacing.four },
});

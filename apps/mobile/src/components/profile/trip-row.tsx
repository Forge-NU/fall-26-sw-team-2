import { Pressable, StyleSheet, View } from 'react-native';
import type { TripResponse } from 'shared-types';

import { Icon } from '@/components/icon';
import { AppText } from '@/components/ui/app-text';
import { Media } from '@/components/ui/media';
import { Skeleton } from '@/components/ui/skeleton';
import { ProfileTokens } from '@/constants/profile-tokens';
import { Radii, Spacing, Theme } from '@/constants/theme';
import { placesLabel } from '@/lib/post-location';
import { formatDateRange, formatShortDateRange } from '@/utils/local-date';
import { prefetchTrip } from '@/lib/trip-cache';

const T = ProfileTokens.tripRow;

/**
 * One trip on a profile (PROF-01a): photo, title (with a Draft pill), then
 * "place · dates · N places". Places are counted like the trip page counts
 * them, not posts. Pressing it opens the trip page.
 */
export function TripRow({ trip, onPress }: { trip: TripResponse; onPress?: () => void }) {
  const draft = trip.status === 'draft';
  const dates = formatDateRange(trip.startDate, trip.endDate);
  const places = placesLabel(trip.placeCount);
  // Like the trip card: the city and the dates without the year, so the line
  // fits ("Porto · Dec 4 – 6 · No places yet"). VoiceOver keeps the full ones.
  const city = trip.destination.split(',')[0].trim();
  const shortDates = formatShortDateRange(trip.startDate, trip.endDate);
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={`${trip.title}${draft ? ', draft' : ''}, ${trip.destination}, ${dates}, ${places}`}
      disabled={!onPress}
      onPress={onPress}
      // A head start on the trip page (DATA-1)
      onPressIn={onPress ? () => prefetchTrip(trip.id) : undefined}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <Media seed={trip.id} url={trip.coverImageUrl ?? undefined} style={styles.cover} />
      <View style={styles.copy}>
        <View style={styles.titleRow}>
          <AppText variant="headline" numberOfLines={1} style={styles.title}>
            {trip.title}
          </AppText>
          {draft && (
            <View style={styles.draft}>
              <AppText variant="caption" color="textSecondary">
                Draft
              </AppText>
            </View>
          )}
        </View>
        <AppText variant="footnote" color="textSecondary" numberOfLines={1}>
          {city} · {shortDates} · {places}
        </AppText>
      </View>
      {onPress && <Icon name="chevron-right" color="neutral500" />}
    </Pressable>
  );
}

/** A trip row while the list loads (PROF-08b): a square and two lines */
export function TripRowSkeleton() {
  return (
    <View style={styles.row}>
      <Skeleton width={T.cover} height={T.cover} style={styles.skeletonCover} />
      <View style={styles.copy}>
        <Skeleton width="60%" />
        <Skeleton width="40%" />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.twelve,
    paddingVertical: T.paddingVertical,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Theme.colors.border,
  },
  pressed: { backgroundColor: Theme.colors.card },
  cover: { width: T.cover, height: T.cover, borderRadius: T.coverRadius },
  skeletonCover: { borderRadius: T.coverRadius },
  copy: { flex: 1, minWidth: 0, gap: Spacing.half },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  title: { flexShrink: 1 },
  draft: {
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.half,
    borderRadius: Radii.full,
    backgroundColor: Theme.colors.backgroundElement,
  },
});

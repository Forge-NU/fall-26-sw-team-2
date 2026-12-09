import { Pressable, StyleSheet, View } from 'react-native';
import type { PlanningTripResponse } from 'shared-types';

import { Icon } from '@/components/icon';
import { AppText } from '@/components/ui/app-text';
import { AvatarStack } from '@/components/ui/avatar-stack';
import { Media } from '@/components/ui/media';
import { TripCardTokens } from '@/constants/trip-card-tokens';
import { Colors } from '@/constants/theme';
import { useTripMembers } from '@/hooks/use-trip-members';
import { planningSubtitle } from '@/lib/bucket';
import { peopleNames } from '@/lib/trip-page';
import { prefetchTrip } from '@/lib/trip-cache';

const T = TripCardTokens.planningRow;

type PlanningTripRowProps = {
  trip: PlanningTripResponse;
  meId: string;
  onPress: () => void;
};

/**
 * A trip you own or joined, in Saved's Planning list (SHARE-10): its photo,
 * title, dates and bucket size, and who's on it. The faces come from the
 * trip's members, the same cached list the trip page's people line uses.
 */
export function PlanningTripRow({ trip, meId, onPress }: PlanningTripRowProps) {
  const members = useTripMembers(trip.id);
  const people = members.data?.items ?? [];
  const subtitle = planningSubtitle(trip, meId);
  const names = people.length > 0 ? peopleNames(people, meId) : null;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[trip.title, subtitle, names].filter(Boolean).join('. ')}
      accessibilityHint="Opens the trip's bucket"
      onPress={onPress}
      // A head start on the trip page (DATA-1)
      onPressIn={() => prefetchTrip(trip.id)}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <Media seed={trip.id} url={trip.coverImageUrl ?? undefined} iconSize={T.iconSize} style={styles.thumb} />
      <View style={styles.text}>
        <AppText variant="headline" numberOfLines={1}>
          {trip.title}
        </AppText>
        <AppText variant="footnote" color="textSecondary" numberOfLines={1}>
          {subtitle}
        </AppText>
        {people.length > 0 ? <AvatarStack people={people} /> : null}
      </View>
      <Icon name="chevron-right" size={T.chevronSize} color="neutral500" />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: T.gap,
    paddingVertical: T.paddingVertical,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.light.border,
  },
  pressed: { opacity: 0.6 },
  thumb: { width: T.thumbSize, height: T.thumbSize, borderRadius: T.thumbRadius, overflow: 'hidden' },
  text: { flex: 1, minWidth: 0, gap: T.textGap, alignItems: 'flex-start' },
});

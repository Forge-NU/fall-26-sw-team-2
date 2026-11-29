import { Pressable, StyleSheet, View } from 'react-native';
import type { TripResponse } from 'shared-types';

import { BottomSheet } from '@/components/bottom-sheet';
import { Icon, type IconName } from '@/components/icon';
import { AppText } from '@/components/ui/app-text';
import { Media } from '@/components/ui/media';
import { StoryTokens } from '@/constants/story-tokens';
import { Radii, Spacing, Theme } from '@/constants/theme';
import { IconSizes } from '@/constants/icon-tokens';
import { formatDateRange } from '@/utils/local-date';

const T = StoryTokens.chooser;

// The fields the chooser shows, so callers can pass a full TripResponse
export type ChooserTrip = Pick<TripResponse, 'id' | 'title' | 'startDate' | 'endDate' | 'coverImageUrl'>;

type TripChooserSheetProps = {
  visible: boolean;
  trips: ChooserTrip[];
  selectedId: string | null;
  onSelect: (tripId: string) => void;
  /** Shows the "Post without a trip" row when provided */
  onPostWithoutTrip?: () => void;
  onCreateTrip: () => void;
  onClose: () => void;
  /** iOS only: called once the sheet has finished closing */
  onDismiss?: () => void;
};

/** "Choose a trip" for a story (CREATE-04): your active trips, no trip, or a new one */
export function TripChooserSheet({
  visible,
  trips,
  selectedId,
  onSelect,
  onPostWithoutTrip,
  onCreateTrip,
  onClose,
  onDismiss,
}: TripChooserSheetProps) {
  return (
    <BottomSheet visible={visible} onClose={onClose} onDismiss={onDismiss} title="Choose a trip" gap={0}>
      {trips.map((trip) => {
        const selected = trip.id === selectedId;
        return (
          <Pressable
            key={trip.id}
            accessibilityRole="radio"
            accessibilityLabel={`${trip.title}, ${formatDateRange(trip.startDate, trip.endDate)}`}
            accessibilityState={{ checked: selected }}
            onPress={() => onSelect(trip.id)}
            style={({ pressed }) => [styles.row, styles.divided, pressed && styles.pressed]}>
            <Media seed={trip.id} url={trip.coverImageUrl ?? undefined} iconSize={IconSizes.accessory} style={styles.thumb} />
            <View style={styles.text}>
              <AppText variant="headline" numberOfLines={1}>
                {trip.title}
              </AppText>
              <AppText variant="subhead" color="textSecondary" numberOfLines={1}>
                {formatDateRange(trip.startDate, trip.endDate)}
              </AppText>
            </View>
            <View style={[styles.radio, selected && styles.radioOn]}>
              {selected ? <View style={styles.radioDot} /> : null}
            </View>
          </Pressable>
        );
      })}

      {onPostWithoutTrip ? (
        <ActionRow icon="circle-minus" label="Post without a trip" onPress={onPostWithoutTrip} divided />
      ) : null}
      <ActionRow icon="plus" label="New trip" onPress={onCreateTrip} tinted />
    </BottomSheet>
  );
}

function ActionRow({
  icon,
  label,
  onPress,
  divided,
  tinted,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  divided?: boolean;
  /** The plus in a soft coral square, for New trip */
  tinted?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.row, divided && styles.divided, pressed && styles.pressed]}>
      <View style={[styles.symbol, tinted && styles.symbolTinted]}>
        <Icon name={icon} size={IconSizes.row} color={tinted ? 'coral500' : 'neutral700'} />
      </View>
      <AppText variant="headline" style={styles.text}>
        {label}
      </AppText>
      <Icon name="chevron-right" size={IconSizes.accessory} color="placeholderGray" />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.twelve,
    paddingVertical: Spacing.twelve,
  },
  divided: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: Theme.colors.border },
  pressed: { opacity: 0.6 },
  thumb: { width: T.thumbSize, height: T.thumbSize, borderRadius: T.thumbRadius },
  text: { flex: 1, minWidth: 0 },
  radio: {
    width: T.radioSize,
    height: T.radioSize,
    borderRadius: Radii.full,
    borderWidth: T.radioBorderWidth,
    borderColor: T.radioBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioOn: { borderColor: T.radioOn },
  radioDot: { width: T.radioDot, height: T.radioDot, borderRadius: Radii.full, backgroundColor: T.radioOn },
  symbol: {
    width: T.symbolSize,
    height: T.symbolSize,
    borderRadius: T.symbolRadius,
    alignItems: 'center',
    justifyContent: 'center',
  },
  symbolTinted: { backgroundColor: T.symbolBackground },
});

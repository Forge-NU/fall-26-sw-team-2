import { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { TripResponse } from 'shared-types';

import { getErrorMessage } from '@/api/client';
import { Icon } from '@/components/icon';
import { PlaceSearchList, type PickedTripPlace } from '@/components/trips/place-search-list';
import { RangeCalendar, RangeSummary } from '@/components/trips/range-calendar';
import { AppText } from '@/components/ui/app-text';
import { Button } from '@/components/ui/button';
import { IconButton } from '@/components/ui/icon-button';
import { Input } from '@/components/ui/input';
import { ScreenHeader } from '@/components/ui/screen-header';
import { useToast } from '@/components/ui/toast-provider';
import { MaxContentWidth, Spacing, Theme } from '@/constants/theme';
import { IconSizes } from '@/constants/icon-tokens';
import { useCreateTrip } from '@/hooks/use-trips';
import {
  charCount,
  nextRange,
  toCreateTripRequest,
  TRIP_LIMITS,
  tripRangeSummary,
  tripTextFromPlace,
  type DateRange,
} from '@/lib/trip-form';
import { TRIP_ERROR_FALLBACKS } from '@/lib/trips';

export type NewTripFlowProps = {
  /** Called once the trip exists, after the "Trip created" toast */
  onCreated: (trip: TripResponse) => void;
  onClose: () => void;
};

/**
 * New trip in two steps (#163): where (TRIP-01a), then when (TRIP-01b). The
 * name starts as the picked place and can be edited with the pencil. Used by
 * the New trip screen and, as `NewTripSheet`, from the composer (#162).
 */
export function NewTripFlow({ onCreated, onClose }: NewTripFlowProps) {
  const createTrip = useCreateTrip();
  const { showToast } = useToast();
  const [place, setPlace] = useState<PickedTripPlace | null>(null);
  const [title, setTitle] = useState('');
  const [editingName, setEditingName] = useState(false);
  const [range, setRange] = useState<DateRange>({ startDate: null, endDate: null });

  const pickPlace = (picked: PickedTripPlace) => {
    setPlace(picked);
    setTitle(tripTextFromPlace(picked.suggestion).title);
    setEditingName(false);
  };

  if (!place) {
    return (
      <View style={styles.content}>
        <ScreenHeader
          largeTitle
          title="Where to?"
          right={<IconButton icon="x" variant="surface" accessibilityLabel="Close" onPress={onClose} />}
        />
        <PlaceSearchList onPick={pickPlace} />
      </View>
    );
  }

  const { destination } = tripTextFromPlace(place.suggestion);
  const trimmed = title.trim();
  const nameError = !trimmed
    ? 'Add a trip name.'
    : charCount(trimmed) > TRIP_LIMITS.title
      ? `Keep it under ${TRIP_LIMITS.title} characters.`
      : undefined;
  const hasDates = range.startDate !== null && range.endDate !== null;

  const create = () => {
    if (nameError) {
      setEditingName(true);
      return;
    }
    if (!hasDates || createTrip.isPending) return;
    createTrip.mutate(
      toCreateTripRequest({ title, destination, locationId: place.location.id, ...range }),
      {
        onSuccess: (trip) => {
          showToast({ message: 'Trip created', variant: 'success' });
          onCreated(trip);
        },
        onError: (error) =>
          showToast({
            message: getErrorMessage(error, { ...TRIP_ERROR_FALLBACKS, other: "Couldn't create the trip. Try again." }),
            variant: 'error',
          }),
      },
    );
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.content}>
      <View style={styles.nav}>
        <IconButton icon="chevron-left" variant="surface" accessibilityLabel="Back to places" onPress={() => setPlace(null)} />
        <IconButton icon="x" variant="surface" accessibilityLabel="Close" onPress={onClose} />
      </View>

      <ScrollView contentContainerStyle={styles.when} keyboardShouldPersistTaps="handled">
        {editingName ? (
          <Input
            autoFocus
            label="Trip name"
            value={title}
            onChangeText={setTitle}
            error={nameError}
            maxLength={TRIP_LIMITS.title * 2}
            returnKeyType="done"
            onSubmitEditing={() => !nameError && setEditingName(false)}
            onBlur={() => !nameError && setEditingName(false)}
          />
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Trip name: ${trimmed}. Edit name`}
            onPress={() => setEditingName(true)}
            style={({ pressed }) => [styles.titleRow, pressed && styles.pressed]}>
            <AppText variant="display" numberOfLines={2} style={styles.title}>
              {trimmed}
            </AppText>
            <Icon name="pencil" size={IconSizes.action} color="placeholderGray" />
          </Pressable>
        )}

        <View style={styles.place}>
          <Icon name="map-pin" size={IconSizes.accessory} color="placeholderGray" />
          <AppText variant="subhead" color="textSecondary" numberOfLines={1}>
            {destination}
          </AppText>
        </View>

        <RangeCalendar
          startDate={range.startDate}
          endDate={range.endDate}
          onPressDay={(day) => setRange((current) => nextRange(current, day))}
        />
      </ScrollView>

      <View style={styles.footer}>
        <RangeSummary
          text={hasDates ? tripRangeSummary(range.startDate!, range.endDate!) : 'Tap a day to start, then the last day'}
        />
        <Button
          title="Create trip"
          size="large"
          filled
          disabled={!hasDates}
          loading={createTrip.isPending}
          onPress={create}
        />
      </View>
    </KeyboardAvoidingView>
  );
}

export type NewTripSheetProps = {
  visible: boolean;
  onCreated: (trip: TripResponse) => void;
  onClose: () => void;
};

/** New trip as a sheet over another screen (CREATE-05), for the composer (#162) */
export function NewTripSheet({ visible, onCreated, onClose }: NewTripSheetProps) {
  if (!visible) return null;
  return (
    <Modal
      visible
      animationType="slide"
      presentationStyle={Platform.OS === 'ios' ? 'pageSheet' : 'fullScreen'}
      onRequestClose={onClose}>
      <SafeAreaView edges={Platform.OS === 'ios' ? ['bottom'] : ['top', 'bottom']} style={styles.sheet}>
        <NewTripFlow onCreated={onCreated} onClose={onClose} />
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1, backgroundColor: Theme.colors.background },
  content: {
    flex: 1,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.three,
    gap: Spacing.three,
    backgroundColor: Theme.colors.background,
  },
  nav: { flexDirection: 'row', justifyContent: 'space-between' },
  when: { gap: Spacing.twelve, paddingBottom: Spacing.three },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  title: { flexShrink: 1 },
  place: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, marginBottom: Spacing.two },
  footer: { gap: Spacing.twelve, paddingBottom: Spacing.two },
  pressed: { opacity: 0.6 },
});

import { router, useLocalSearchParams } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { PostResponse, TripResponse } from 'shared-types';

import { getErrorMessage } from '@/api/client';
import { Icon, type IconName } from '@/components/icon';
import { PlaceSearchList } from '@/components/trips/place-search-list';
import { RangeCalendar } from '@/components/trips/range-calendar';
import { tripErrorState } from '@/components/trips/trip-error-state';
import { TripPhotoSheet, tripPhotos } from '@/components/trips/trip-photo-sheet';
import { AppText } from '@/components/ui/app-text';
import { Button } from '@/components/ui/button';
import { IconButton } from '@/components/ui/icon-button';
import { Input } from '@/components/ui/input';
import { Media } from '@/components/ui/media';
import { Screen } from '@/components/ui/screen';
import { ScreenHeader } from '@/components/ui/screen-header';
import { useToast } from '@/components/ui/toast-provider';
import { MaxContentWidth, Radii, Spacing, Theme } from '@/constants/theme';
import { IconSizes } from '@/constants/icon-tokens';
import { useDeleteTrip, useTrip, useTripPosts, useUpdateTrip } from '@/hooks/use-trips';
import { confirmAction } from '@/lib/confirm';
import {
  hasErrors,
  nextRange,
  toUpdateTripRequest,
  TRIP_LIMITS,
  tripRangeText,
  tripTextFromPlace,
  validateTripForm,
  type TripFormValues,
} from '@/lib/trip-form';
import { defaultTripPhoto, TRIP_ERROR_FALLBACKS } from '@/lib/trips';

type EditValues = TripFormValues & { coverMediaId: string | null };

// Edit trip (#163 REB-6, TRIP-08): name, where, when and the trip photo on
// one screen, and Delete trip with the system alert (TRIP-09).
export default function EditTripScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const trip = useTrip(id);
  const posts = useTripPosts(id);
  const error = trip.error ?? posts.error;
  const close = () => router.back();

  return (
    <Screen
      loading={trip.isPending || posts.isPending}
      error={error}
      onRetry={() => {
        void trip.refetch();
        void posts.refetch();
      }}
      errorState={tripErrorState(error)}
      header={<ScreenHeader title="Edit trip" left={{ icon: 'x', label: 'Close', onPress: close }} />}>
      {trip.data && posts.data ? <EditTripForm trip={trip.data} posts={posts.data} onClose={close} /> : null}
    </Screen>
  );
}

function EditTripForm({ trip, posts, onClose }: { trip: TripResponse; posts: PostResponse[]; onClose: () => void }) {
  const updateTrip = useUpdateTrip(trip.id);
  const deleteTrip = useDeleteTrip(trip.id);
  const { showToast } = useToast();

  const initial: EditValues = {
    title: trip.title,
    destination: trip.destination,
    locationId: trip.location?.id ?? null,
    startDate: trip.startDate,
    endDate: trip.endDate,
    coverMediaId: trip.coverMediaId,
  };
  const [values, setValues] = useState(initial);
  const [submitted, setSubmitted] = useState(false);
  const [calendarOpen, setCalendarOpen] = useState(true);
  const [pickingPlace, setPickingPlace] = useState(false);
  const [pickingPhoto, setPickingPhoto] = useState(false);

  const postDates = posts.map((post) => post.visitedOn);
  const photos = tripPhotos(posts);
  const errors = submitted ? validateTripForm(values, postDates) : {};
  const dateError = errors.startDate ?? errors.endDate;
  const set = (changes: Partial<EditValues>) => setValues((current) => ({ ...current, ...changes }));

  // The thumbnail: the picked photo, or what the trip shows by default
  const coverUrl = values.coverMediaId
    ? photos.find((photo) => photo.id === values.coverMediaId)?.url
    : defaultTripPhoto(posts)?.url;

  const save = () => {
    setSubmitted(true);
    if (hasErrors(validateTripForm(values, postDates))) return;
    const changes = toUpdateTripRequest(initial, values);
    if (Object.keys(changes).length === 0) return onClose();
    updateTrip.mutate(changes, {
      onSuccess: () => {
        showToast({ message: 'Trip updated', variant: 'success' });
        onClose();
      },
      onError: (err) =>
        showToast({
          message: getErrorMessage(err, { ...TRIP_ERROR_FALLBACKS, other: "Couldn't save your changes. Try again." }),
          variant: 'error',
        }),
    });
  };

  const confirmDelete = () =>
    confirmAction({
      title: 'Delete this trip?',
      // Only a fact the title doesn't already say
      message: posts.length > 0 ? `Its ${posts.length} ${posts.length === 1 ? 'post' : 'posts'} will be deleted too.` : undefined,
      confirmLabel: 'Delete',
      destructive: true,
      onConfirm: () =>
        deleteTrip.mutate(undefined, {
          onSuccess: () => {
            showToast({ message: 'Trip deleted', variant: 'success' });
            // Close this sheet and the deleted trip's page
            router.dismissAll();
          },
          onError: (err) =>
            showToast({
              message: getErrorMessage(err, { ...TRIP_ERROR_FALLBACKS, other: "Couldn't delete the trip. Try again." }),
              variant: 'error',
            }),
        }),
    });

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.flex}>
      <ScrollView style={styles.flex} contentContainerStyle={styles.fields} keyboardShouldPersistTaps="handled">
        <Input
          label="Trip name"
          value={values.title}
          onChangeText={(title) => set({ title })}
          error={errors.title}
          maxLength={TRIP_LIMITS.title * 2}
        />

        <View style={styles.group}>
          <Row icon="map-pin" label="Where" value={values.destination} onPress={() => setPickingPlace(true)}>
            <Icon name="chevron-right" size={IconSizes.accessory} color="placeholderGray" />
          </Row>
          <View style={styles.divider} />
          <Row
            icon="calendar-days"
            label="When"
            value={values.startDate && values.endDate ? tripRangeText(values.startDate, values.endDate) : 'Pick dates'}
            expanded={calendarOpen}
            onPress={() => setCalendarOpen((open) => !open)}>
            <Icon name="chevron-down" size={IconSizes.accessory} color="placeholderGray" />
          </Row>
          {calendarOpen ? (
            <View style={styles.calendar}>
              <RangeCalendar
                startDate={values.startDate}
                endDate={values.endDate}
                onPressDay={(day) => set(nextRange(values, day))}
              />
            </View>
          ) : null}
          {dateError ? (
            <AppText variant="footnote" color="error" accessibilityLiveRegion="polite" style={styles.groupError}>
              {dateError}
            </AppText>
          ) : null}
        </View>

        <View style={styles.group}>
          <Row icon="image" label="Trip photo" onPress={() => setPickingPhoto(true)}>
            <Media seed={trip.id} url={coverUrl} iconSize={IconSizes.inline} style={styles.thumb} />
            <Icon name="chevron-right" size={IconSizes.accessory} color="placeholderGray" />
          </Row>
        </View>

        <Pressable
          accessibilityRole="button"
          disabled={deleteTrip.isPending}
          onPress={confirmDelete}
          style={({ pressed }) => [styles.delete, (pressed || deleteTrip.isPending) && styles.pressed]}>
          <AppText variant="label" color="error">
            Delete trip
          </AppText>
        </Pressable>
      </ScrollView>

      <Button title="Save changes" size="large" filled loading={updateTrip.isPending} onPress={save} style={styles.save} />

      <TripPhotoSheet
        visible={pickingPhoto}
        photos={photos}
        selectedId={values.coverMediaId}
        onSelect={(coverMediaId) => set({ coverMediaId })}
        onClose={() => setPickingPhoto(false)}
      />
      {pickingPlace ? (
        <Modal
          visible
          animationType="slide"
          presentationStyle={Platform.OS === 'ios' ? 'pageSheet' : 'fullScreen'}
          onRequestClose={() => setPickingPlace(false)}>
          <SafeAreaView edges={Platform.OS === 'ios' ? ['bottom'] : ['top', 'bottom']} style={styles.sheet}>
            <View style={styles.sheetContent}>
              <ScreenHeader
                largeTitle
                title="Where to?"
                right={
                  <IconButton icon="x" variant="surface" accessibilityLabel="Close" onPress={() => setPickingPlace(false)} />
                }
              />
              <PlaceSearchList
                onPick={({ location, suggestion }) => {
                  // The name stays; only where the trip is changes
                  set({ locationId: location.id, destination: tripTextFromPlace(suggestion).destination });
                  setPickingPlace(false);
                }}
              />
            </View>
          </SafeAreaView>
        </Modal>
      ) : null}
    </KeyboardAvoidingView>
  );
}

type RowProps = {
  icon: IconName;
  label: string;
  value?: string;
  expanded?: boolean;
  onPress: () => void;
  children?: ReactNode;
};

// One row of the grouped card: icon, label, value on the right, then an accessory
function Row({ icon, label, value, expanded, onPress, children }: RowProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={value ? `${label}: ${value}` : label}
      accessibilityState={expanded === undefined ? undefined : { expanded }}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <Icon name={icon} size={IconSizes.row} color="neutral700" />
      <AppText variant="body">{label}</AppText>
      <AppText variant="body" color="textSecondary" numberOfLines={1} style={styles.value}>
        {value ?? ''}
      </AppText>
      {children}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  fields: { gap: Spacing.three, paddingBottom: Spacing.four },
  group: { borderRadius: Radii.lg, backgroundColor: Theme.colors.card, overflow: 'hidden' },
  row: {
    minHeight: Spacing.six - Spacing.two,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.twelve,
    paddingHorizontal: Spacing.three,
  },
  value: { flex: 1, textAlign: 'right' },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: Theme.colors.border, marginLeft: Spacing.three },
  calendar: { paddingHorizontal: Spacing.three, paddingBottom: Spacing.three },
  groupError: { paddingHorizontal: Spacing.three, paddingBottom: Spacing.three },
  thumb: { width: Spacing.five + Spacing.one, height: Spacing.five + Spacing.one, borderRadius: Radii.sm },
  delete: { alignSelf: 'center', paddingVertical: Spacing.two, paddingHorizontal: Spacing.three },
  save: { width: '100%', marginTop: Spacing.two },
  pressed: { opacity: 0.6 },
  sheet: { flex: 1, backgroundColor: Theme.colors.background },
  sheetContent: {
    flex: 1,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.three,
    gap: Spacing.three,
  },
});

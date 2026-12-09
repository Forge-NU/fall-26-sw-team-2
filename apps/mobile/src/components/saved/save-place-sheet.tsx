import { LinearGradient } from 'expo-linear-gradient';
import { skipToken, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Platform,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import type { LocationResponse, PlanningTripResponse } from 'shared-types';

import { addToBucket, listBucket, removeBucketItem } from '@/api/bucket';
import { BottomSheet } from '@/components/bottom-sheet';
import { Icon } from '@/components/icon';
import { AppText } from '@/components/ui/app-text';
import { ActionRow } from '@/components/ui/action-row';
import { PlaceListTokens } from '@/constants/place-list-tokens';
import { LoadError } from '@/components/ui/load-error';
import { Media } from '@/components/ui/media';
import { PlaceSave } from '@/components/ui/place-save';
import { Skeleton } from '@/components/ui/skeleton';
import { Colors, Radii, Spacing } from '@/constants/theme';
import { useCurrentUser } from '@/lib/current-user';
import { createBucketSaveAction } from '@/lib/places/bucket-save';
import { placeSaveActions } from '@/lib/places/actions';
import { placeKeys, type SaveState } from '@/lib/places/save-state';
import { allPages, loadSaveSheet } from '@/lib/places/sheet-state';
import { showToast } from '@/lib/toast';

export function SavePlaceSheet({
  place,
  visible = true,
  onClose,
  onClosed,
}: {
  place: LocationResponse;
  visible?: boolean;
  onClose: () => void;
  /** Once the sheet has finished sliding away */
  onClosed?: () => void;
}) {
  const client = useQueryClient();
  const window = useWindowDimensions();
  const [leaving, setLeaving] = useState(false);
  const newTrip = () => {
    onClose();
    router.push('/trips/new');
  };
  const viewer = useCurrentUser();
  const changeBucket = useMemo(
    () =>
      createBucketSaveAction(client, viewer.id, {
        items: (tripId) =>
          allPages((cursor, signal) => listBucket(tripId, cursor, signal)),
        add: (tripId, locationId) => addToBucket(tripId, { locationId }),
        remove: removeBucketItem,
      }),
    [client, viewer.id],
  );
  const [message, setMessage] = useState<string>();
  const sheet = useQuery({
    queryKey: placeKeys.sheet(place.id),
    queryFn: ({ signal }) => loadSaveSheet(place.id, signal),
    staleTime: 0,
  });
  const state = useQuery<SaveState>({
    queryKey: placeKeys.state(place.id),
    queryFn: skipToken,
  });
  const busy = useRef(false);
  const [bucketPending, setBucketPending] = useState(false);
  useEffect(() => {
    if (
      !sheet.data ||
      sheet.isFetching ||
      busy.current ||
      client.getQueryData<SaveState>(placeKeys.state(place.id))?.pending
    )
      return;
    const { savedIn, bucketsAvailable, savedAnywhere } = sheet.data;
    const buckets = savedIn.trips.filter((t) => t.inBucket).map((t) => t.id);
    client.setQueryData<SaveState>(placeKeys.state(place.id), {
      personal: savedIn.savedByMe,
      buckets,
      saved:
        savedIn.savedByMe ||
        buckets.length > 0 ||
        (!bucketsAvailable &&
          (savedAnywhere ??
            client.getQueryData<SaveState>(placeKeys.state(place.id))?.saved ??
            Boolean(place.savedByMe))),
      pending: false,
    });
  }, [sheet.data, sheet.isFetching, client, place.id, place.savedByMe]);

  const togglePersonal = async () => {
    if (!state.data || busy.current || state.data.pending) return;
    const saved = !state.data.personal;
    setMessage(undefined);
    if (!(await placeSaveActions.personal(place, saved)))
      setMessage("Couldn't update My places. Try again.");
  };
  const toggleTrip = async (trip: PlanningTripResponse) => {
    if (!sheet.data || !state.data || state.data.pending || busy.current)
      return;
    busy.current = true;
    setBucketPending(true);
    setMessage(undefined);
    try {
      const error = await changeBucket(place, trip.id, trip.myRole === 'owner');
      if (error) {
        setMessage(error);
        showToast({ message: error, variant: 'error' });
      }
    } finally {
      busy.current = false;
      setBucketPending(false);
    }
  };
  return (
    <BottomSheet
      toastHost
      visible={visible && !leaving}
      onDismiss={() => {
        if (leaving) newTrip();
        onClosed?.();
      }}
      onClose={onClose}
      title="Save place"
      subtitle={[place.name, place.city].filter(Boolean).join(' · ')}
      gap={Spacing.two}>
      <ScrollView
        style={{
          maxHeight: window.height * PlaceListTokens.sheetContentHeightRatio,
        }}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled">
        {sheet.isPending ? (
          [0, 1, 2, 3].map((i) => (
            <Skeleton key={i} height={Spacing.fortyEight} />
          ))
        ) : sheet.isError ? (
          <LoadError
            what="your save options"
            onRetry={() => void sheet.refetch()}
          />
        ) : (
          <>
            <View style={styles.row}>
              <View style={styles.tile}>
                <Icon
                  name="bookmark-filled"
                  color="coral500"
                  size={Spacing.twenty}
                />
              </View>
              <AppText variant="headline" style={styles.text}>
                My places
              </AppText>
              <PlaceSave
                saved={state.data?.personal ?? sheet.data.savedIn.savedByMe}
                onPress={() => void togglePersonal()}
                placeName="in My places"
                disabled={!state.data || state.data.pending || bucketPending}
              />
            </View>
            <AppText variant="headline" style={styles.section}>
              Your trips
            </AppText>
            {!sheet.data.bucketsAvailable && (
              <AppText variant="subhead" color="textSecondary">
                Saving to trips is coming soon. You can still save to My places.
              </AppText>
            )}
            {sheet.data.trips.map((trip) => (
              <View key={trip.id} style={styles.row}>
                {trip.coverImageUrl ? (
                  <Media
                    seed={trip.id}
                    url={trip.coverImageUrl}
                    style={styles.cover}
                  />
                ) : (
                  <LinearGradient
                    colors={[
                      Colors.light.brandLogo,
                      Colors.light.brandLogoSoft,
                    ]}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={styles.cover}
                  />
                )}
                <View style={styles.text}>
                  <AppText variant="headline" numberOfLines={1}>
                    {trip.title}
                  </AppText>
                  <AppText variant="subhead" color="textSecondary">
                    {trip.myRole === 'collaborator'
                      ? `${trip.owner.firstName}'s trip · `
                      : ''}
                    {trip.bucketCount
                      ? `${trip.bucketCount} ${trip.bucketCount === 1 ? 'place' : 'places'}`
                      : 'No places yet'}
                  </AppText>
                </View>
                {sheet.data.bucketsAvailable && (
                  <PlaceSave
                    saved={state.data?.buckets.includes(trip.id) ?? false}
                    onPress={() => void toggleTrip(trip)}
                    placeName={`in ${trip.title}`}
                    disabled={
                      !state.data || state.data.pending || bucketPending
                    }
                  />
                )}
              </View>
            ))}
            {!sheet.data.trips.length && (
              <AppText variant="subhead" color="textSecondary">
                Create a trip to start collecting places together.
              </AppText>
            )}
            <ActionRow
              title="New trip"
              icon="plus"
              onPress={() => {
                setLeaving(true);
                if (Platform.OS !== 'ios') newTrip();
              }}
            />
          </>
        )}
        {message && (
          <AppText
            variant="subhead"
            color="error"
            accessibilityLiveRegion="polite">
            {message}
          </AppText>
        )}
      </ScrollView>
    </BottomSheet>
  );
}
const styles = StyleSheet.create({
  content: { paddingBottom: Spacing.three, gap: Spacing.two },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.twelve,
    paddingVertical: Spacing.twelve,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.light.border,
  },
  text: { flex: 1, minWidth: 0, gap: Spacing.half },
  section: { paddingTop: Spacing.three, paddingBottom: Spacing.two },
  tile: {
    width: Spacing.fortyEight,
    height: Spacing.fortyEight,
    borderRadius: Radii.sm,
    backgroundColor: Colors.light.accentSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cover: {
    width: Spacing.fortyEight,
    height: Spacing.fortyEight,
    borderRadius: Radii.sm,
  },
});

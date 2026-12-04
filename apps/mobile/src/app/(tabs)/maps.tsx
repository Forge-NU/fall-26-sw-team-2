import { useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-screens/experimental';

import ExploreScreen, { type TravelerRequest } from '@/components/explore/explore-screen';
import { useFirstFocus } from '@/hooks/use-first-focus';

/**
 * The Maps tab. Native tabs render every tab at launch, so the map (and its
 * location prompt) waits until the tab is first opened. The bottom safe area
 * includes the tab bar, which keeps the map's cards and sheets above it.
 *
 * openTravelerMap (lib/map/traveler-map.ts) opens it with
 * ?traveler=<userId>&at=<tap time> (MAP-4 #95). The profile's Map button that
 * called it left with the REB-11 redesign (#168), which has no place for it.
 */
export default function MapsTab() {
  const opened = useFirstFocus();
  const { traveler, at, placeId } = useLocalSearchParams<{ traveler?: string; at?: string; placeId?: string }>();
  const savedPlaceRequest = useMemo(() => placeId ? { id: placeId, at: at ?? '' } : null, [placeId, at]);
  const request = useMemo<TravelerRequest | null>(
    () => (traveler ? { userId: traveler, at: at ?? '' } : null),
    [traveler, at],
  );
  return (
    <SafeAreaView edges={{ bottom: true }} style={styles.screen}>
      {opened ? <ExploreScreen travelerRequest={request} savedPlaceRequest={savedPlaceRequest} /> : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
});

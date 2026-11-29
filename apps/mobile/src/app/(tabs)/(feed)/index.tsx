import { router } from 'expo-router';
import { useState } from 'react';
import { Platform, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { TripCard } from '@/components/content/trip-card';
import { StoriesRow } from '@/components/feed/stories-row';
import { YUJI_HEADER_HEIGHT, YujiHeader } from '@/components/yuji-header';
import { Spacing, Theme } from '@/constants/theme';
import { feedTrips, type FeedTrip } from '@/data/feed-trips';
import { shareTrip } from '@/lib/share-trip';

export default function FeedScreen() {
  // One feed, from people you follow: no Local / Friends / FYP row (FEED-2 #27)
  const cards = feedTrips('friends');
  const insets = useSafeAreaInsets();
  const [scrolled, setScrolled] = useState(false);

  // The page runs under the status bar and the header floats over it, so
  // cards scroll behind the frosted header (FEED-01b). On iOS the scroll
  // view's automatic insets add the status bar on top (and the tab bar below),
  // so it rests at -insets.top; elsewhere the content pads for it instead.
  const autoTop = Platform.OS === 'ios' ? insets.top : 0;
  return (
    <View style={styles.screen}>
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.content, { paddingTop: insets.top - autoTop + YUJI_HEADER_HEIGHT + Spacing.two }]}
        scrollIndicatorInsets={{ top: YUJI_HEADER_HEIGHT }}
        onScroll={(e) => setScrolled(e.nativeEvent.contentOffset.y + autoTop > 0)}
        scrollEventThrottle={16}>
        <StoriesRow />
        <View style={styles.stream}>
          {cards.map((card) => (
            <FeedCard key={card.trip.id} card={card} />
          ))}
        </View>
      </ScrollView>
      <View style={styles.header}>
        <YujiHeader scrolled={scrolled} topInset={insets.top} />
      </View>
    </View>
  );
}

// Cards open the shared trip page. Until FEED-2 (#27) replaces the mock trips,
// their ids aren't real trips: the page shows "Trip not found" with Go back
// (the API rejects the id with a 400, or the mocks 404 it), and Share sends a
// link that won't open.
function FeedCard({ card }: { card: FeedTrip }) {
  const { trip } = card;
  // `visitedOn` (YYYY-MM-DD) opens the page on that day's tab
  const openTrip = (day?: string) =>
    router.push({ pathname: '/trips/[id]', params: day ? { id: trip.id, day } : { id: trip.id } });

  return (
    <TripCard
      trip={trip}
      dayPreviews={card.dayPreviews}
      meta={card.meta}
      verified={card.verified}
      stops={card.stops}
      // Counts only: the mock trips have no real ids to save. FEED-2 (#27)
      // switches this to tripStats(trip) with the real feed.
      stats={[{ key: 'saves', label: 'saves', icon: 'bookmark', count: trip.saveCount }]}
      caption={card.caption}
      lovedBy={card.lovedBy}
      onPress={() => openTrip()}
      onDayPress={openTrip}
      onShare={() => shareTrip(trip)}
    />
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Theme.colors.background },
  header: { position: 'absolute', top: 0, left: 0, right: 0 },
  content: {
    gap: Spacing.three,
    paddingBottom: Spacing.four,
  },
  stream: {
    gap: Spacing.three,
    paddingHorizontal: Spacing.three,
  },
});

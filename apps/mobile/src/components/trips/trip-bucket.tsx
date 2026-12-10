import { useState, type ReactNode } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import type { BucketItemResponse, PlanningTripResponse } from 'shared-types';

import { listPlanningTrips } from '@/api/collaboration';
import { queryKeys } from '@/api/query-keys';
import { ListEmpty, ListFooter } from '@/components/content/list-states';
import { EditNoteSheet } from '@/components/trips/edit-note-sheet';
import { AppText } from '@/components/ui/app-text';
import { Avatar } from '@/components/ui/avatar';
import { Message } from '@/components/ui/message';
import { SwipeRow } from '@/components/ui/swipe-row';
import { Colors, Spacing } from '@/constants/theme';
import { TripPageTokens } from '@/constants/trip-page-tokens';
import { useBucket, useEditBucketNote, useRemoveBucketItem } from '@/hooks/use-bucket';
import { useInfiniteList } from '@/hooks/use-infinite-list';
import { BUCKET_FULL_MESSAGE, bucketTotal, canEditNote, canRemove, isBucketFull } from '@/lib/bucket';
import { displayName } from '@/lib/display-name';
import { openPlaceOnMap } from '@/lib/map/place-on-map';
import { placeArea } from '@/lib/places/area';
import { canUseBuckets } from '@/lib/places/sheet-state';
import { uniqueById } from '@/lib/engagement-cache';
import { PlaceAttribution, placeSources } from '@/components/location/place-attribution';
import { EntranceItem } from '@/components/ui/entrance-item';
import { useListEntrance } from '@/hooks/use-list-entrance';

const T = TripPageTokens.bucket;

type TripBucketProps = {
  /** The trip header, which scrolls with the list */
  header: ReactNode;
  tripId: string;
  meId: string;
  /** The owner can remove any place; everyone else only their own */
  isOwner: boolean;
  /** Room for the footer (or the home indicator) under the last row */
  bottomInset: number;
  /** Refreshes the rest of the page (the trip, its posts and people) */
  onRefresh: () => void;
};

/**
 * The Bucket side of the trip page (SHARE-08 to 09d), for people on the trip:
 * the places they want to go, newest first. Tap a place for its map sheet,
 * tap your own note to edit it, and swipe a row left to remove it (yours, or
 * any if you're the owner). Places only come in through the + on posts,
 * search and the map (#139), so there's no add button.
 *
 * Until #136 BUCKET-1 is live the bucket can't load outside mock mode, so it
 * shows as empty, the same way the Save sheet hides its trips.
 */
export function TripBucket({ header, tripId, meId, isOwner, bottomInset, onRefresh }: TripBucketProps) {
  const available = canUseBuckets();
  const bucket = useBucket(tripId, available);
  // For the full banner: the bucket's pages don't carry a total
  const planning = useInfiniteList<PlanningTripResponse>({
    queryKey: queryKeys.planningTrips,
    fetchPage: listPlanningTrips,
    enabled: available,
  });
  const editNote = useEditBucketNote(tripId);
  const remove = useRemoveBucketItem(tripId);
  const [editing, setEditing] = useState<BucketItemResponse | null>(null);
  // Not the queries' isRefetching: a refresh after a change shouldn't pull the control open
  const [refreshing, setRefreshing] = useState(false);

  const items = available ? uniqueById(bucket.items) : [];
  const entrance = useListEntrance(available && !bucket.isPending);
  const full = available && isBucketFull(bucketTotal(planning.data, tripId, items.length));

  const refresh = () => {
    onRefresh();
    if (!available) return;
    setRefreshing(true);
    void Promise.all([bucket.refetch(), planning.refetch()]).finally(() => setRefreshing(false));
  };

  return (
    <>
      <FlatList
        style={styles.flex}
        data={items}
        keyExtractor={(item) => item.id}
        ListHeaderComponent={
          <>
            {header}
            {full && items.length > 0 ? (
              <View style={[styles.gutter, styles.banner]}>
                <Message type="info" text={BUCKET_FULL_MESSAGE} />
              </View>
            ) : null}
          </>
        }
        renderItem={({ item, index }) => (
          <EntranceItem entrance={entrance} index={index} style={styles.gutter}>
            <BucketRow
              item={item}
              meId={meId}
              isOwner={isOwner}
              onEditNote={() => setEditing(item)}
              onRemove={() => remove.mutate(item)}
            />
          </EntranceItem>
        )}
        ListEmptyComponent={
          <ListEmpty
            list={available ? bucket : undefined}
            badge
            icon="bookmark-outline"
            title="No places yet"
            description={
              'Places get added with the + on posts, search and the map.\nOnly people on this trip can see the bucket.'
            }
            errorWhat="the bucket"
            style={styles.empty}
          />
        }
        ListFooterComponent={
          available ? (
            <>
              <ListFooter list={bucket} />
              <PlaceAttribution sources={placeSources(items.map((item) => item.location))} />
            </>
          ) : undefined
        }
        onEndReached={bucket.loadMore}
        onEndReachedThreshold={0.5}
        refreshing={refreshing}
        onRefresh={refresh}
        contentContainerStyle={{ paddingBottom: bottomInset }}
      />
      <EditNoteSheet
        item={editing}
        onClose={() => setEditing(null)}
        onSave={(item, note) => {
          setEditing(null);
          if (note !== item.note) editNote.mutate({ item, note });
        }}
      />
    </>
  );
}

type BucketRowProps = {
  item: BucketItemResponse;
  meId: string;
  isOwner: boolean;
  onEditNote: () => void;
  onRemove: () => void;
};

// Name and area, who added it, and the note under them in a gray box
function BucketRow({ item, meId, isOwner, onEditNote, onRemove }: BucketRowProps) {
  const { location, addedBy, note } = item;
  const mine = canEditNote(item, meId);
  const removable = canRemove(item, meId, isOwner);
  const area = placeArea(location);
  const adder = addedBy.id === meId ? 'you' : displayName(addedBy);
  // VoiceOver can't swipe or find the note box's tap, so the row offers both
  const actions = [
    ...(mine ? [{ name: 'note', label: note ? 'Edit note' : 'Add a note' }] : []),
    ...(removable ? [{ name: 'remove', label: 'Remove from bucket' }] : []),
  ];

  return (
    <SwipeRow enabled={removable} onRemove={onRemove}>
      <View style={styles.row}>
        <View style={styles.top}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={[location.name, area, `Added by ${adder}`, note].filter(Boolean).join('. ')}
            accessibilityHint="Opens it on the map"
            accessibilityActions={actions}
            onAccessibilityAction={(event) => {
              if (event.nativeEvent.actionName === 'note') onEditNote();
              if (event.nativeEvent.actionName === 'remove') onRemove();
            }}
            onPress={() => openPlaceOnMap(location.id)}
            style={({ pressed }) => [styles.place, pressed && styles.pressed]}>
            <AppText variant="headline" numberOfLines={1}>
              {location.name}
            </AppText>
            {area ? (
              <AppText variant="subhead" color="textSecondary" numberOfLines={1}>
                {area}
              </AppText>
            ) : null}
          </Pressable>
          <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <Avatar name={displayName(addedBy)} uri={addedBy.avatarUrl} size="adder" />
          </View>
        </View>
        {mine ? (
          // Yours: tap to edit, or to add one. Read out with the row above.
          <Pressable
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            onPress={onEditNote}
            style={({ pressed }) => [styles.note, pressed && styles.pressed]}>
            <AppText variant="subhead" color={note ? 'text' : 'textPlaceholder'}>
              {note ?? 'Add a note'}
            </AppText>
          </Pressable>
        ) : note ? (
          <View style={styles.note} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <AppText variant="subhead">{note}</AppText>
          </View>
        ) : null}
      </View>
    </SwipeRow>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  gutter: { paddingHorizontal: Spacing.three },
  banner: { paddingTop: T.listPaddingTop, marginBottom: T.bannerMarginBottom },
  empty: { marginTop: T.emptyMarginTop },
  // Opaque, so the Remove button stays hidden until the row slides
  row: {
    gap: T.rowGap,
    paddingVertical: T.rowPaddingVertical,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.light.border,
    backgroundColor: Colors.light.background,
  },
  top: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  place: { flex: 1, minWidth: 0, gap: T.titleGap },
  pressed: { opacity: 0.6 },
  note: {
    paddingHorizontal: T.notePaddingHorizontal,
    paddingVertical: T.notePaddingVertical,
    borderRadius: T.noteRadius,
    backgroundColor: Colors.light.backgroundElement,
  },
});

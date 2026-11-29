import { useState } from 'react';
import { ActivityIndicator, FlatList, Modal, Platform, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { TripResponse } from 'shared-types';

import { ListFooter } from '@/components/content/list-states';
import { Icon } from '@/components/icon';
import { NewTripSheet } from '@/components/trips/new-trip-flow';
import { AppText } from '@/components/ui/app-text';
import { EmptyState } from '@/components/ui/empty-state';
import { IconButton } from '@/components/ui/icon-button';
import { LoadError } from '@/components/ui/load-error';
import { Media } from '@/components/ui/media';
import { ScreenHeader } from '@/components/ui/screen-header';
import { PostTokens } from '@/constants/post-tokens';
import { MaxContentWidth, Spacing, Theme } from '@/constants/theme';
import { IconSizes } from '@/constants/icon-tokens';
import type { useMyTripPages } from '@/hooks/use-trips';
import { formatDateRange } from '@/utils/local-date';

const F = PostTokens.field;
const T = PostTokens.trip;

export type TripSelectProps = {
  trip: TripResponse | null;
  /** "Day 4 · Thu, Oct 15" under the trip name */
  subtitle: string;
  /** Your trips a page at a time (#152) */
  trips: ReturnType<typeof useMyTripPages>;
  /** The selected trip is still loading on its own (it isn't in the loaded pages yet) */
  loading?: boolean;
  disabled?: boolean;
  onChange: (trip: TripResponse) => void;
};

/**
 * The Trip field on Add post (CREATE-07) and the Choose trip sheet it opens
 * (CREATE-10a). The sheet loads more trips as you scroll; with none it offers
 * New trip (CREATE-10b), which comes back with the new trip selected.
 */
export function TripSelect({ trip, subtitle, trips, loading = false, disabled, onChange }: TripSelectProps) {
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const busy = loading || (trips.isPending && !trip);

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={trip ? `Trip: ${trip.title}, ${subtitle}. Change trip` : 'Choose a trip'}
        disabled={disabled}
        onPress={() => setOpen(true)}
        style={({ pressed }) => [styles.field, pressed && styles.pressed]}>
        <Icon name="calendar-days" size={IconSizes.row} color="neutral700" />
        <View style={styles.fieldText}>
          <AppText variant="body" numberOfLines={1} color={trip ? 'text' : 'textSecondary'}>
            {trip?.title ?? 'Choose a trip'}
          </AppText>
          {trip ? (
            <AppText variant="footnote" color="textSecondary" numberOfLines={1}>
              {subtitle}
            </AppText>
          ) : null}
        </View>
        {busy ? (
          <ActivityIndicator color={Theme.colors.primary} />
        ) : (
          <Icon name="chevron-right" size={IconSizes.accessory} color="placeholderGray" />
        )}
      </Pressable>

      {open ? (
        <Modal
          visible
          animationType="slide"
          presentationStyle={Platform.OS === 'ios' ? 'pageSheet' : 'fullScreen'}
          onRequestClose={() => setOpen(false)}>
          <SafeAreaView edges={Platform.OS === 'ios' ? ['bottom'] : ['top', 'bottom']} style={styles.sheet}>
            <View style={styles.sheetContent}>
              <ScreenHeader
                largeTitle
                title="Choose trip"
                right={<IconButton icon="x" variant="surface" accessibilityLabel="Close" onPress={() => setOpen(false)} />}
              />
              <FlatList
                data={trips.items}
                keyExtractor={(item) => item.id}
                contentContainerStyle={styles.list}
                ItemSeparatorComponent={Separator}
                onEndReached={trips.loadMore}
                onEndReachedThreshold={0.5}
                ListFooterComponent={<ListFooter list={trips} />}
                ListEmptyComponent={
                  trips.isPending ? (
                    <ActivityIndicator style={styles.loading} color={Theme.colors.primary} />
                  ) : trips.isError ? (
                    <LoadError what="your trips" onRetry={() => void trips.refetch()} style={styles.empty} />
                  ) : (
                    <EmptyState
                      icon="airplane-outline"
                      title="No trips yet"
                      description="Posts live in a trip. Create one first."
                      action={{ title: 'New trip', onPress: () => setCreating(true) }}
                      style={styles.empty}
                    />
                  )
                }
                renderItem={({ item }) => {
                  const selected = item.id === trip?.id;
                  return (
                    <Pressable
                      accessibilityRole="radio"
                      accessibilityState={{ checked: selected }}
                      accessibilityLabel={`${item.title}, ${formatDateRange(item.startDate, item.endDate)}, ${item.destination}${item.status === 'draft' ? ', draft' : ''}`}
                      onPress={() => {
                        onChange(item);
                        setOpen(false);
                      }}
                      style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
                      <Media seed={item.id} url={item.coverImageUrl ?? undefined} iconSize={IconSizes.inline} style={styles.thumb} />
                      <View style={styles.rowText}>
                        <View style={styles.titleRow}>
                          <AppText variant="headline" numberOfLines={1} style={styles.title}>
                            {item.title}
                          </AppText>
                          {item.status === 'draft' ? (
                            <View style={styles.draft}>
                              <AppText variant="caption" style={styles.draftText}>
                                Draft
                              </AppText>
                            </View>
                          ) : null}
                        </View>
                        <AppText variant="subhead" color="textSecondary" numberOfLines={1}>
                          {formatDateRange(item.startDate, item.endDate)} · {item.destination}
                        </AppText>
                      </View>
                      <View style={[styles.radio, selected && styles.radioSelected]}>
                        {selected ? <View style={styles.radioDot} /> : null}
                      </View>
                    </Pressable>
                  );
                }}
              />
            </View>
          </SafeAreaView>
          {/* Inside the sheet's modal, so it opens on top of it */}
          <NewTripSheet
            visible={creating}
            onClose={() => setCreating(false)}
            onCreated={(created) => {
              setCreating(false);
              setOpen(false);
              onChange(created);
            }}
          />
        </Modal>
      ) : null}
    </>
  );
}

function Separator() {
  return <View style={styles.separator} />;
}

const styles = StyleSheet.create({
  field: {
    minHeight: F.minHeight,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.twelve,
    paddingHorizontal: F.paddingHorizontal,
    paddingVertical: F.paddingVertical,
    borderRadius: F.radius,
    borderWidth: 1,
    borderColor: F.border,
    backgroundColor: Theme.colors.background,
  },
  fieldText: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.7 },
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
  list: { flexGrow: 1, paddingBottom: Spacing.four },
  loading: { marginTop: Spacing.five },
  empty: { flex: 1, justifyContent: 'center' },
  separator: { height: StyleSheet.hairlineWidth, backgroundColor: Theme.colors.border },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.twelve, paddingVertical: Spacing.twelve },
  thumb: { width: T.thumb, height: T.thumb, borderRadius: T.thumbRadius },
  rowText: { flex: 1, minWidth: 0 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  title: { flexShrink: 1 },
  draft: {
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.half,
    borderRadius: Spacing.two,
    backgroundColor: T.draftBackground,
  },
  draftText: { color: T.draftText },
  radio: {
    width: T.radio,
    height: T.radio,
    borderRadius: T.radio / 2,
    borderWidth: 1.5,
    borderColor: T.radioBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioSelected: { borderColor: T.radioSelected },
  radioDot: { width: T.radioDot, height: T.radioDot, borderRadius: T.radioDot / 2, backgroundColor: T.radioSelected },
});

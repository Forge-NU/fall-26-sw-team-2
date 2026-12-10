import { LocationSave, NewPlaceSave } from '@/components/saved/place-save-provider';
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import type { LocationDetailResponse, LocationPeopleSort, LocationRating, LocationResponse } from 'shared-types';

import type { ProviderPlace } from '@/api/locations';
import { PlaceAttribution, placeSources } from '@/components/location/place-attribution';
import { getLocationDetail, getLocationPeople, getLocationPhotos, mapScope, type MapFilters } from '@/api/map';
import { queryKeys } from '@/api/query-keys';
import { Icon } from '@/components/icon';
import { AppText } from '@/components/ui/app-text';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { IconButton } from '@/components/ui/icon-button';
import { LoadError } from '@/components/ui/load-error';
import { Media } from '@/components/ui/media';
import { Skeleton } from '@/components/ui/skeleton';
import { StarRating } from '@/components/ui/star-rating';
import { ButtonTokens } from '@/constants/button-tokens';
import { MapTokens } from '@/constants/map-tokens';
import { Colors, Radii, Spacing } from '@/constants/theme';
import { displayName } from '@/lib/display-name';
import { personStats, placeSubtitle, ratingLine, savesLabel } from '@/lib/map/live-map';

/**
 * What the sheet shows: a place on Yuji (from its pin, a search result or a
 * lookup), or a place from search nobody has posted at or saved yet
 */
export type SheetPlace = { kind: 'yuji'; location: LocationResponse } | { kind: 'new'; place: ProviderPlace };

type BodyProps = {
  place: SheetPlace;
  filters: MapFilters;
  onClose: () => void;
  /** On one traveler's map (MAP-4 #95): "See everyone's posts here" clears the filter */
  onShowEveryone?: () => void;
};

/** The place sheet (MAP-3 #47, frames 03a, 03b and 04), on the location detail endpoints */
export function PlaceSheetBody({ place, filters, onClose, onShowEveryone }: BodyProps) {
  if (place.kind === 'new') {
    const { name, address, city } = place.place;
    return (
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <TitleRow title={name} subtitle={[address, city].find(Boolean) ?? ''} onClose={onClose} newPlace={place.place} />
        <View style={styles.newPlace}>
          <NoRatings />
          <NoPosts />
        </View>
        <PlaceAttribution sources={['google']} />
      </ScrollView>
    );
  }
  return (
    <YujiPlace
      id={place.location.id}
      name={place.location.name}
      filters={filters}
      onClose={onClose}
      onShowEveryone={onShowEveryone}
    />
  );
}

function YujiPlace({
  id,
  name,
  filters,
  onClose,
  onShowEveryone,
}: {
  id: string;
  name: string;
  filters: MapFilters;
  onClose: () => void;
  onShowEveryone?: () => void;
}) {
  const detail = useQuery({
    queryKey: queryKeys.location(id, mapScope(filters)),
    queryFn: () => getLocationDetail(id, filters),
  });

  if (detail.isError) {
    return (
      <ScrollView contentContainerStyle={styles.content}>
        <TitleRow title={name} subtitle="" onClose={onClose} />
        <LoadError what="this place" onRetry={() => void detail.refetch()} />
      </ScrollView>
    );
  }

  const location = detail.data;
  return (
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <TitleRow
        title={location?.name ?? name}
        subtitle={location ? placeSubtitle(location) : null}
        onClose={onClose}
        location={location}
      />
      {!location ? (
        <Skeleton height={MapTokens.searchBarHeight + Spacing.two} style={styles.ratingCard} />
      ) : location.postCount === 0 ? (
        <View style={styles.newPlace}>
          <NoRatings />
          <NoPosts />
        </View>
      ) : (
        <PlaceContent location={location} filters={filters} />
      )}
      <PlaceAttribution sources={placeSources([location])} />
      {onShowEveryone ? (
        <Button
          title="See everyone’s posts here"
          variant="tertiary"
          size="small"
          onPress={onShowEveryone}
          style={styles.everyone}
        />
      ) : null}
    </ScrollView>
  );
}

function PlaceContent({ location, filters }: { location: LocationDetailResponse; filters: MapFilters }) {
  const [sort, setSort] = useState<LocationPeopleSort>('saves');
  const photos = useQuery({
    queryKey: queryKeys.locationPhotos(location.id, mapScope(filters)),
    queryFn: () => getLocationPhotos(location.id, filters),
  });
  const people = useQuery({
    queryKey: queryKeys.locationPeople(location.id, mapScope(filters), sort),
    queryFn: () => getLocationPeople(location.id, filters, sort),
  });

  return (
    <>
      {location.rating ? <RatingSummary audience={filters.userId ? 'everyone' : filters.audience} rating={location.rating} /> : <NoRatings />}

      {photos.isError ? (
        <LoadError what="the photos" onRetry={() => void photos.refetch()} />
      ) : photos.data?.items.length === 0 ? null : (
        <>
          <SectionHeader title="Most-saved photos" />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.photos}>
            {photos.data
              ? photos.data.items.map((post) => (
                  <Pressable
                    key={post.id}
                    accessibilityRole="button"
                    accessibilityLabel={`Post by ${post.author.firstName}, ${savesLabel(post.saveCount)}`}
                    onPress={() => router.push({ pathname: '/posts/[id]', params: { id: post.id } })}
                    style={styles.photoTile}>
                    <Media
                      seed={post.id}
                      url={post.media.find((m) => m.mediaType === 'image')?.url}
                      style={styles.photo}
                    />
                    <AppText variant="footnote" color="textSecondary">
                      {savesLabel(post.saveCount)}
                    </AppText>
                  </Pressable>
                ))
              : [0, 1, 2].map((i) => (
                  <Skeleton key={i} width={MapTokens.photo.width} height={MapTokens.photo.height} />
                ))}
          </ScrollView>
        </>
      )}

      <SectionHeader title="People who logged this" />
      <View style={styles.sortRow}>
        <Chip label="Most saves" selected={sort === 'saves'} onPress={() => setSort('saves')} />
        <Chip label="Most reviews" selected={sort === 'reviews'} onPress={() => setSort('reviews')} />
      </View>
      {people.isError ? (
        <LoadError what="who logged this" onRetry={() => void people.refetch()} />
      ) : !people.data ? (
        [0, 1].map((i) => <Skeleton key={i} height={MapTokens.thumbnail} style={styles.personSkeleton} />)
      ) : (
        // Not UserRow: this row puts the stats beside the name, adds the trip
        // line and opens the trip, not the profile (frame 03b)
        people.data.items.map((person) => {
          const fullName = displayName(person.user);
          return (
            <Pressable
              key={person.user.id}
              accessibilityRole="button"
              accessibilityLabel={`${fullName}, ${personStats(person.saveCount, person.reviewCount)}, ${person.trip.title}`}
              accessibilityHint="Opens their trip"
              onPress={() => router.push({ pathname: '/trips/[id]', params: { id: person.trip.id } })}
              style={styles.person}>
              <Avatar name={fullName} uri={person.user.avatarUrl} size="row" />
              <View style={styles.personText}>
                <View style={styles.personTop}>
                  <AppText variant="headline" numberOfLines={1} style={styles.personName}>
                    {fullName}
                  </AppText>
                  <AppText variant="footnote" color="textSecondary">
                    {personStats(person.saveCount, person.reviewCount)}
                  </AppText>
                </View>
                <AppText variant="footnote" color="textSecondary" numberOfLines={1}>
                  {person.trip.title}
                </AppText>
              </View>
            </Pressable>
          );
        })
      )}
    </>
  );
}

function TitleRow({ title, subtitle, onClose, location, newPlace }: { title: string; subtitle: string | null; onClose: () => void; location?: LocationResponse; newPlace?: ProviderPlace }) {
  return (
    <View style={styles.titleRow}>
      <View style={styles.titleText}>
        <View style={styles.nameRow}>
          <AppText variant="title" accessibilityRole="header" style={styles.name}>
            {title}
          </AppText>
          {/* The 44 point target overhangs the 28 point name line, so the area
              sits just under the name (MAP-03a) */}
          <View style={styles.save}>
            {location ? <LocationSave place={location} /> : newPlace ? <NewPlaceSave place={newPlace} /> : null}
          </View>
        </View>
        {subtitle === null ? (
          <Skeleton width="60%" />
        ) : subtitle ? (
          <AppText variant="subhead" color="textSecondary">
            {subtitle}
          </AppText>
        ) : null}
      </View>
      <IconButton
        icon="x"
        accessibilityLabel="Close"
        color="neutral500"
        iconSize={MapTokens.closeGlyph}
        onPress={onClose}
        // A 32 point gray circle (frame 03a), with the 44 point tap area kept
        hitSlop={(ButtonTokens.minHeight - MapTokens.closeButton) / 2}
        style={styles.close}
      />
    </View>
  );
}

function RatingSummary({ audience, rating }: { audience: MapFilters['audience']; rating: LocationRating }) {
  return (
    <View style={styles.ratingCard}>
      <Icon name="star" size={MapTokens.ratingStar} color="coral500" />
      <AppText variant="headline">{ratingLine(audience, rating)}</AppText>
    </View>
  );
}

function NoRatings() {
  return (
    <View style={styles.noRatings}>
      <StarRating value={null} size="small" />
      <AppText variant="footnote" color="textSecondary">
        No ratings yet
      </AppText>
    </View>
  );
}

function NoPosts() {
  return (
    <View style={styles.noPosts}>
      <Icon name="image" size={Spacing.four} color="neutral500" />
      <AppText variant="headline" style={styles.noPostsTitle}>
        No posts yet
      </AppText>
      <AppText variant="subhead" color="textSecondary">
        Be the first to post from here.
      </AppText>
    </View>
  );
}

function SectionHeader({ title }: { title: string }) {
  return (
    <AppText variant="headline" accessibilityRole="header" style={styles.section}>
      {title}
    </AppText>
  );
}

type ActionsProps = {
  /** Hidden for a dropped pin: a pin belongs to its one post */
  onLogVisit?: () => void;
};

/** The sheet's sticky footer */
export function PlaceActions({ onLogVisit }: ActionsProps) {
  if (!onLogVisit) return null;
  return <Button title="Log a visit" variant="primary" size="large" onPress={onLogVisit} />;
}

const styles = StyleSheet.create({
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one },
  save: { marginVertical: -Spacing.two },
  name: { flexShrink: 1 },
  content: { paddingHorizontal: Spacing.three, paddingBottom: Spacing.four },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.twelve, paddingTop: Spacing.two, paddingBottom: Spacing.three },
  titleText: { flex: 1, gap: Spacing.one },
  close: {
    width: MapTokens.closeButton,
    height: MapTokens.closeButton,
    minWidth: MapTokens.closeButton,
    minHeight: MapTokens.closeButton,
    padding: 0,
    backgroundColor: Colors.light.backgroundElement,
  },
  ratingCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one + Spacing.half,
    paddingLeft: Spacing.four,
    paddingRight: Spacing.three,
    paddingVertical: Spacing.three,
    borderRadius: Radii.lg,
    backgroundColor: Colors.light.card,
  },
  newPlace: { gap: Spacing.three },
  noRatings: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  noPosts: {
    alignItems: 'center',
    gap: Spacing.one,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.twenty,
    borderRadius: Radii.lg,
    backgroundColor: Colors.light.card,
  },
  noPostsTitle: { marginTop: Spacing.one },
  section: { paddingTop: Spacing.four, paddingBottom: Spacing.two },
  photos: { gap: Spacing.two },
  photoTile: { gap: Spacing.one },
  photo: { width: MapTokens.photo.width, height: MapTokens.photo.height, borderRadius: Radii.md },
  sortRow: { flexDirection: 'row', gap: Spacing.two, paddingBottom: Spacing.one },
  person: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.twelve,
    paddingVertical: Spacing.twelve,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.light.border,
  },
  personText: { flex: 1, minWidth: 0, gap: Spacing.half },
  personTop: { flexDirection: 'row', alignItems: 'baseline', gap: Spacing.two },
  personName: { flexShrink: 1 },
  personSkeleton: { marginTop: Spacing.twelve },
  everyone: { alignSelf: 'center', marginTop: Spacing.three },
});

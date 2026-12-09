import { LocationSave } from '@/components/saved/place-save-provider';
import { useState, type ReactNode } from 'react';
import { ActivityIndicator, FlatList, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import type { PlaceSuggestion, SearchItems, SearchPerson, SearchPlace, SearchType } from 'shared-types';

import { PlaceAttribution, placeSources, type PlaceSource } from '@/components/location/place-attribution';
import { worldPlacesNotOnYuji } from '@/lib/search/world-places';
import { PostCard } from '@/components/content/post-card';
import { TripCard } from '@/components/content/trip-card';
import { UserRow } from '@/components/content/user-row';
import { AppText } from '@/components/ui/app-text';
import { Chip, MenuButton } from '@/components/ui/chip';
import { EmptyState } from '@/components/ui/empty-state';
import { FiltersButton } from '@/components/ui/filters-button';
import { LoadError } from '@/components/ui/load-error';
import { MenuPopover } from '@/components/ui/menu-popover';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Skeleton } from '@/components/ui/skeleton';
import { SearchTokens } from '@/constants/search-tokens';
import { Colors, Radii, Spacing, Theme } from '@/constants/theme';
import { useFollow } from '@/hooks/use-follow';
import type { useSearch } from '@/hooks/use-search';
import { useCurrentUser } from '@/lib/current-user';
import { CATEGORY_OPTIONS } from '@/lib/map/live-map';
import {
  datesLabel,
  minRatingOf,
  RATING_OPTIONS,
  ratingChoice,
  resultCountLabel,
  SEARCH_TABS,
  searchControls,
  SORT_OPTIONS,
  TAB_LABELS,
} from '@/lib/search/filters';
import { placeAreaLine } from '@/lib/search/place-line';

type Props = {
  search: ReturnType<typeof useSearch>;
  /** Opens the Filters sheet; `dates` opens it on the calendar (the Trips scope's Dates button) */
  onFilters: (options?: { dates?: boolean }) => void;
  /** The filters sheet is open, so the Filters button shows as on */
  filtersOpen?: boolean;
  onPlace: (place: SearchPlace) => void;
  onProfile: (userId: string) => void;
  onTrip: (trip: SearchItems['trips']) => void;
  /** Opens the post itself; there's no preview */
  onPost: (post: SearchItems['posts']) => void;
  /** Real-world places from search (LOC-4), listed under the app's own places (All and Places). */
  world?: { places: PlaceSuggestion[]; searching: boolean; openingId: string | null; onPress: (place: PlaceSuggestion) => void };
};

// The All preview's sections, in order. Empty ones are hidden.
const SECTIONS = ['people', 'places', 'trips', 'posts'] as const;
const SEGMENTS = SEARCH_TABS.map((key) => ({ key, label: TAB_LABELS[key] }));

/**
 * Search results in the map's sheet (REB-9 #166, frames MAP-05a to 05i): the
 * scopes, the category chips on All and Places, then the count and that
 * scope's controls over the results. Under 2 characters it shows nothing else.
 */
export function SearchResultsPanel({ search, onFilters, filtersOpen = false, onPlace, onProfile, onTrip, onPost, world }: Props) {
  const [menu, setMenu] = useState<'sort' | 'rating' | null>(null);
  const [headerHeight, setHeaderHeight] = useState(0);
  const controls = searchControls(search.tab);
  const { filters, setFilters } = search;

  const render = (type: SearchType, item: SearchItems[SearchType]) => {
    if (type === 'people') return <Person person={item as SearchPerson} onPress={() => onProfile(item.id)} />;
    if (type === 'places') return <PlaceRow place={item as SearchPlace} onPress={() => onPlace(item as SearchPlace)} />;
    if (type === 'trips') {
      const trip = item as SearchItems['trips'];
      return <TripCard trip={trip} onPress={() => onTrip(trip)} onUserPress={() => onProfile(trip.owner.id)} />;
    }
    const post = item as SearchItems['posts'];
    return <PostCard post={post} onPress={() => onPost(post)} onUserPress={() => onProfile(post.author.id)} />;
  };

  // Places from search, minus any already listed as Yuji places. This only
  // sees the places on screen.
  const showWorld =
    world && (search.tab === 'all' || search.tab === 'places') && search.status === 'ready';
  const appPlaces =
    search.tab === 'all'
      ? (search.preview?.places ?? [])
      : search.tab === 'places'
        ? ((search.page?.items as SearchPlace[] | undefined) ?? [])
        : [];
  const worldPlaces = showWorld ? worldPlacesNotOnYuji(world.places, appPlaces) : [];
  // Google's credit for Yuji places whose names come from Google (LOC-8),
  // when the world list doesn't already show it
  const appGoogle = placeSources(appPlaces).includes('google') && !worldPlaces.some((p) => p.latitude === null);
  const worldSection =
    showWorld || appGoogle ? (
      <>
        {showWorld ? <WorldPlaces {...world} places={worldPlaces} /> : null}
        {appGoogle ? <PlaceAttribution sources={['google']} /> : null}
      </>
    ) : null;

  // What's loaded, for the count and the empty state
  const preview = search.preview;
  const count =
    search.tab === 'all'
      ? SECTIONS.reduce((n, type) => n + (preview?.[type].length ?? 0), 0)
      : (search.page?.items.length ?? 0);
  const more =
    search.tab === 'all'
      ? SECTIONS.some((type) => (preview?.[type].length ?? 0) >= search.previewLimit)
      : search.page?.nextCursor != null;
  const nothing = search.status === 'ready' && count === 0 && worldPlaces.length === 0 && !world?.searching;

  const dates = datesLabel(filters);
  const rating = RATING_OPTIONS.find((o) => o.value === ratingChoice(filters.minRating));
  const sortLabel = SORT_OPTIONS.find((o) => o.value === filters.sort)?.label ?? 'Most relevant';

  const header = (
    <View style={styles.header} onLayout={(e) => setHeaderHeight(e.nativeEvent.layout.height)}>
      <SegmentedControl
        segments={SEGMENTS}
        value={search.tab}
        onChange={(tab) => {
          setMenu(null);
          search.setTab(tab);
        }}
        accessibilityLabel="Search in"
      />
      {controls.categories && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          style={styles.chipsScroll}
          contentContainerStyle={styles.chips}>
          {CATEGORY_OPTIONS.map((option) => (
            <Chip
              key={option.value}
              label={option.label}
              selected={filters.category === option.value}
              // One at a time; tap again to show everything
              onPress={() =>
                setFilters((f) => ({ ...f, category: f.category === option.value ? null : option.value }))
              }
            />
          ))}
        </ScrollView>
      )}
      {/* Stays up while a filter change reloads or fails, so the control just
          used doesn't vanish; only the count waits for the results */}
      {search.status !== 'idle' && (
        <View style={styles.resultsHeader}>
          {search.status === 'ready' && count > 0 ? (
            <AppText variant="subhead" color="textSecondary" accessibilityLiveRegion="polite">
              {resultCountLabel(search.tab, count, more)}
            </AppText>
          ) : (
            <View />
          )}
          <View style={styles.actions}>
            {controls.sort && (search.status !== 'ready' || count > 0) && (
              <MenuButton
                label={sortLabel}
                on={filters.sort !== 'relevance'}
                accessibilityHint="Choose how results are sorted"
                accessibilityState={{ expanded: menu === 'sort' }}
                onPress={() => setMenu((m) => (m === 'sort' ? null : 'sort'))}
              />
            )}
            {controls.filtersButton && (
              <FiltersButton count={search.activeFilterCount} open={filtersOpen} onPress={() => onFilters()} />
            )}
            {controls.ratingMenu && (
              <MenuButton
                label={filters.minRating === null ? 'Rating' : (rating?.label ?? 'Rating')}
                on={filters.minRating !== null}
                accessibilityState={{ expanded: menu === 'rating' }}
                onPress={() => setMenu((m) => (m === 'rating' ? null : 'rating'))}
              />
            )}
            {controls.datesButton && (
              <MenuButton
                label={dates ?? 'Dates'}
                on={dates !== null}
                chevron={false}
                accessibilityHint="Choose dates"
                onPress={() => onFilters({ dates: true })}
              />
            )}
          </View>
        </View>
      )}
    </View>
  );

  let body: ReactNode;
  if (search.status === 'idle') {
    // Under 2 characters: just the scopes and chips (05f)
    body = null;
  } else if (search.status === 'loading') {
    body = <LoadingResults />;
  } else if (search.status === 'error') {
    body = <LoadError variant="badge" what="results" onRetry={search.retry} style={styles.state} />;
  } else if (nothing) {
    body = (
      <EmptyState
        variant="badge"
        icon="search-outline"
        title="No results"
        description={search.hasActiveFilters ? undefined : 'Try another search.'}
        action={search.hasActiveFilters ? { title: 'Clear filters', variant: 'primary', onPress: search.resetFilters } : undefined}
        style={styles.state}
        accessibilityLiveRegion="polite"
      />
    );
  } else if (search.tab === 'all') {
    body = (
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.list}>
        {SECTIONS.map((type) => {
          const items = preview?.[type] ?? [];
          if (!items.length) return null;
          return (
            <View key={type}>
              <SectionHeader title={TAB_LABELS[type]} onSeeAll={() => search.setTab(type)} />
              <View style={isCard(type) ? styles.cards : undefined}>
                {items.map((item) => (
                  <View key={item.id}>{render(type, item)}</View>
                ))}
              </View>
            </View>
          );
        })}
        {worldSection}
      </ScrollView>
    );
  } else {
    const type = search.tab;
    body = (
      <FlatList
        data={search.page?.items ?? []}
        keyExtractor={(item) => item.id}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.list, styles.firstPageGap]}
        ItemSeparatorComponent={isCard(type) ? CardGap : undefined}
        renderItem={({ item }) => render(type, item)}
        onEndReached={() => {
          void search.loadMore();
        }}
        onEndReachedThreshold={0.4}
        ListFooterComponent={
          search.pageError ? (
            <LoadError what="more results" onRetry={search.retry} />
          ) : search.loadingMore ? (
            <ActivityIndicator color={Theme.colors.iconActive} style={styles.more} />
          ) : (
            (worldSection ?? undefined)
          )
        }
      />
    );
  }

  return (
    <View style={styles.root}>
      {header}
      <View style={styles.body}>{body}</View>
      {menu && (
        <>
          {/* Tapping anywhere else closes the menu */}
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setMenu(null)} accessibilityLabel="Close menu" />
          {menu === 'sort' ? (
            <MenuPopover
              accessibilityLabel="Sort by"
              options={SORT_OPTIONS}
              value={filters.sort}
              onSelect={(sort) => {
                setFilters((f) => ({ ...f, sort }));
                setMenu(null);
              }}
              style={[styles.menu, { top: headerHeight + SearchTokens.menuGap }]}
            />
          ) : (
            <MenuPopover
              accessibilityLabel="Minimum rating"
              options={RATING_OPTIONS}
              value={ratingChoice(filters.minRating)}
              onSelect={(choice) => {
                setFilters((f) => ({ ...f, minRating: minRatingOf(choice) }));
                setMenu(null);
              }}
              style={[styles.menu, { top: headerHeight + SearchTokens.menuGap }]}
            />
          )}
        </>
      )}
    </View>
  );
}

const isCard = (type: SearchType) => type === 'trips' || type === 'posts';

function CardGap() {
  return <View style={styles.cardGap} />;
}

/** Headline title and a coral See all (kit List section header): 24 above, 8 below */
function SectionHeader({ title, onSeeAll }: { title: string; onSeeAll?: () => void }) {
  return (
    <View style={styles.sectionHeader}>
      <AppText variant="headline" accessibilityRole="header">
        {title}
      </AppText>
      {onSeeAll ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`See all ${title.toLowerCase()}`}
          hitSlop={Spacing.twelve}
          onPress={onSeeAll}>
          <AppText variant="subhead" color="textAccent">
            See all
          </AppText>
        </Pressable>
      ) : null}
    </View>
  );
}

/** Same follow as on profiles (#31): useFollow updates the profile, counts, lists and these results. */
function Person({ person, onPress }: { person: SearchPerson; onPress: () => void }) {
  const me = useCurrentUser();
  const follow = useFollow(person.id);
  const { isFollowing } = person;
  return (
    <UserRow
      user={person}
      onPress={onPress}
      action={
        me.id === person.id
          ? undefined
          : {
              title: isFollowing ? 'Following' : 'Follow',
              variant: isFollowing ? 'secondary' : 'tinted',
              loading: follow.isPending,
              onPress: () => follow.toggle(isFollowing),
            }
      }
    />
  );
}

/**
 * Kit Place row: thumbnail, name, then the area ("Lisbon, Portugal"), with
 * "No ratings yet" for a place nobody has rated (05c), with the shared save button.
 */
function PlaceRow({ place, onPress }: { place: SearchPlace; onPress: () => void }) {
  const meta = [placeAreaLine(place), place.rating ? null : 'No ratings yet'].filter(Boolean).join(' · ');
  return (
    <Row
      name={place.name}
      meta={meta}
      trailing={<LocationSave place={place} />}
      onPress={onPress}
      accessibilityLabel={[place.name, meta, place.rating ? `rated ${place.rating.average.toFixed(1)}` : null]
        .filter(Boolean)
        .join(', ')}
    />
  );
}

function Row({
  name,
  meta,
  onPress,
  accessibilityLabel,
  trailing,
}: {
  name: string;
  meta: string;
  onPress: () => void;
  accessibilityLabel: string;
  trailing?: ReactNode;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <View style={styles.thumb} />
      <View style={styles.rowText}>
        <AppText variant="headline" numberOfLines={1}>
          {name}
        </AppText>
        {meta ? (
          <AppText variant="subhead" color="textSecondary" numberOfLines={1}>
            {meta}
          </AppText>
        ) : null}
      </View>
      {trailing}
    </Pressable>
  );
}

/** Places from search with no posts on Yuji yet (More places). Tapping one opens it on the map. */
function WorldPlaces({ places, searching, openingId, onPress }: NonNullable<Props['world']>) {
  if (!places.length) {
    return searching ? <ActivityIndicator color={Theme.colors.iconActive} style={styles.more} /> : null;
  }
  return (
    <View>
      <SectionHeader title="More places" />
      {places.map((place) => (
        <Row
          key={place.placeId}
          name={place.name}
          meta={place.description ?? ''}
          onPress={() => onPress(place)}
          accessibilityLabel={`${place.name}${place.description ? `, ${place.description}` : ''}. Show on map`}
          trailing={openingId === place.placeId ? <ActivityIndicator color={Theme.colors.iconActive} /> : null}
        />
      ))}
      <PlaceAttribution sources={suggestionSources(places)} />
    </View>
  );
}

// Google points of interest come without coordinates (LOC-6); cities and
// countries from Geoapify have them
function suggestionSources(places: PlaceSuggestion[]): PlaceSource[] {
  const sources: PlaceSource[] = [];
  if (places.some((p) => p.latitude === null)) sources.push('google');
  if (places.some((p) => p.latitude !== null)) sources.push('geoapify');
  return sources;
}

/** 05g: two rows, a card, then two lines */
function LoadingResults() {
  const S = SearchTokens.skeleton;
  return (
    <View style={styles.loading} accessibilityLabel="Loading search results" accessibilityRole="progressbar">
      {[0, 1].map((key) => (
        <View key={key} style={styles.skeletonRow}>
          <Skeleton circle width={S.avatar} height={S.avatar} />
          <View style={styles.skeletonText}>
            <Skeleton width={S.nameWidth} />
            <Skeleton width={S.metaWidth} />
          </View>
        </View>
      ))}
      <Skeleton height={S.cardHeight} style={styles.skeletonCard} />
      <Skeleton width={S.lineWide} />
      <Skeleton width={S.lineNarrow} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { gap: Spacing.twelve, paddingHorizontal: Spacing.three, paddingTop: Spacing.two },
  // The chips scroll to the sheet's edges
  chipsScroll: { marginHorizontal: -Spacing.three },
  chips: { gap: Spacing.two, paddingHorizontal: Spacing.three },
  resultsHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two },
  actions: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  body: { flex: 1 },
  list: { paddingHorizontal: Spacing.three, paddingBottom: Spacing.six },
  // A single scope's list starts 12 under the header (05c)
  firstPageGap: { paddingTop: Spacing.twelve },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: Spacing.four,
    paddingBottom: Spacing.two,
  },
  cards: { gap: Spacing.three },
  cardGap: { height: Spacing.three },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.twelve,
    paddingVertical: Spacing.twelve,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.light.border,
  },
  pressed: { opacity: 0.6 },
  thumb: {
    width: SearchTokens.thumbnail,
    height: SearchTokens.thumbnail,
    borderRadius: Radii.sm,
    backgroundColor: Colors.light.accentSubtle,
  },
  rowText: { flex: 1, minWidth: 0 },
  state: { alignSelf: 'center', marginTop: Spacing.five },
  more: { paddingVertical: Spacing.three },
  loading: { paddingHorizontal: Spacing.three, paddingTop: Spacing.three, gap: Spacing.twelve },
  skeletonRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.twelve, paddingVertical: Spacing.twelve },
  skeletonText: { gap: Spacing.two },
  skeletonCard: { borderRadius: Radii.lg, marginTop: Spacing.twelve },
  menu: { position: 'absolute', right: Spacing.three },
});

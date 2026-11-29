import { useQuery } from '@tanstack/react-query';
import * as Location from 'expo-location';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { Animated, Keyboard, Linking, Platform, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import MapView, { type Region } from 'react-native-maps';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type {
  LocationCategory,
  MapAudience,
  MapPlacePin,
  PlaceSuggestion,
  PostResponse,
  SearchPlace,
  TripResponse,
} from 'shared-types';

import { newSearchSessionToken, retrievePlace, type MapboxPlace } from '@/api/locations';
import { lookupMapboxPlace, type MapFilters } from '@/api/map';
import { getMyProfile, getProfile } from '@/api/profiles';
import { queryKeys } from '@/api/query-keys';
import { AroundCard, PersonFilterChip, TravelerEmptyCard } from '@/components/explore/map-cards';
import { mapStyle } from '@/components/explore/map-style';
import { MapTop } from '@/components/explore/map-top';
import { PlaceActions, PlaceSheetBody, type SheetPlace } from '@/components/explore/place-sheet';
import { MapPin } from '@/components/explore/rating-pin';
import { Sheet } from '@/components/explore/sheet';
import { SearchFiltersSheet } from '@/components/search/search-filters-sheet';
import { SearchResultsPanel } from '@/components/search/search-results-panel';
import { BottomSheet } from '@/components/bottom-sheet';
import { PostCard } from '@/components/content/post-card';
import { TripCard } from '@/components/content/trip-card';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast-provider';
import { MapTokens } from '@/constants/map-tokens';
import { Colors, Spacing } from '@/constants/theme';
import { useMapPins, useTravelerPins } from '@/hooks/use-map-pins';
import { usePlaceSearch } from '@/hooks/use-place-search';
import { useSearch } from '@/hooks/use-search';
import { confirmAction } from '@/lib/confirm';
import { encodeComposerPlace } from '@/lib/composer-place';
import { useCurrentUser } from '@/lib/current-user';
import {
  aroundSubtitle,
  aroundTitle,
  DEFAULT_AUDIENCE,
  deltaForFeature,
  fitRegion,
  regionForBounds,
  travelerChipLabel,
  travelerEmptyCopy,
  WORLD_REGION,
  type LatLng,
  type MapRegion,
} from '@/lib/map/live-map';
import { regionFor } from '@/lib/map-zoom';
import type { Coordinate, LocationPermission } from '@/lib/search/filters';
import { isSearchOpen } from '@/lib/search/search-view';

// How far in to zoom on the user, and on a place when its sheet opens
const USER_DELTA = 0.02;
const PLACE_DELTA = 0.014;
// How long after a Map tap brings the tab back a search focus counts as iOS
// restoring it, not the user tapping the field
const SEARCH_REFOCUS_WINDOW_MS = 800;

const placeKey = (place: SheetPlace) => (place.kind === 'yuji' ? place.location.id : `mapbox-${place.place.mapboxId}`);

/**
 * A profile's Map button (MAP-4 #95): show only this person's places. `at`
 * changes on every tap, so tapping it again after clearing the chip applies it
 * again.
 */
export type TravelerRequest = { userId: string; at: string };

/** The Maps tab on live data (MAP-3 #47, docs/architecture/map.md) */
export default function ExploreScreen({
  travelerRequest = null,
}: {
  /** Memoized by the caller: a new object means a new tap */
  travelerRequest?: TravelerRequest | null;
}) {
  const insets = useSafeAreaInsets();
  const { showToast } = useToast();
  const currentUser = useCurrentUser();
  const mapRef = useRef<MapView>(null);
  const [sheetHeight] = useState(() => new Animated.Value(0));
  const [screenH, setScreenH] = useState(700);
  const [screenW, setScreenW] = useState(390);
  const [keyboardVisible, setKeyboardVisible] = useState(false);

  // Filters and the map's settled region
  const [audience, setAudience] = useState<MapAudience>(DEFAULT_AUDIENCE);
  const [category, setCategory] = useState<LocationCategory | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  // The map reports its region once it settles; until then, the world it starts on
  const [region, setRegion] = useState<MapRegion>(WORLD_REGION);

  // One traveler's map (MAP-4 #95): set from a profile's Map button, cleared by the chip's ✕
  const [traveler, setTraveler] = useState<TravelerRequest | null>(travelerRequest);
  const travelerId = traveler?.userId ?? null;

  const filters = useMemo<MapFilters>(
    () => ({ audience, category, userId: travelerId }),
    [audience, category, travelerId],
  );
  const map = useMapPins(region, filters);
  const travelerPins = useTravelerPins(travelerId);
  const isOwnMap = travelerId === currentUser.id;
  // Usually already cached from the profile the Map button was on
  const travelerProfile = useQuery({
    queryKey: isOwnMap ? queryKeys.myProfile : queryKeys.profile(travelerId ?? ''),
    queryFn: ({ signal }) => (isOwnMap ? getMyProfile(signal) : getProfile(travelerId!, signal)),
    enabled: travelerId !== null,
  });
  const travelerName = travelerProfile.data
    ? travelerProfile.data.firstName || travelerProfile.data.username || 'this traveler'
    : null;

  // The open place sheet
  const [selected, setSelected] = useState<SheetPlace | null>(null);
  const [opening, setOpening] = useState(false);

  // Location: the blue dot, Near me, and search's distance
  const [locationOn, setLocationOn] = useState(false);
  const [nearMe, setNearMe] = useState(false);
  const [locating, setLocating] = useState(false);
  const [permission, setPermission] = useState<LocationPermission>('undetermined');
  const [userPosition, setUserPosition] = useState<Coordinate | null>(null);
  const [mapCenter, setMapCenter] = useState<Coordinate>(WORLD_REGION);

  // Search
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchFiltersOpen, setSearchFiltersOpen] = useState(false);
  const [previewContent, setPreviewContent] = useState<{ trip: TripResponse } | { post: PostResponse } | null>(null);
  // Real-world places from Mapbox, shown under the app's own results. A Mapbox
  // session is the /suggest calls plus one /retrieve, so start a new one after each pick.
  const [searchSession, setSearchSession] = useState(newSearchSessionToken);
  const world = usePlaceSearch(query, searchSession);
  const [openingWorldId, setOpeningWorldId] = useState<string | null>(null);

  // A new Map button tap: filter to that person and start over on their
  // places, closing any open search so the chip and map show. Set while
  // rendering, not in an effect, so the old map never shows.
  const [lastRequest, setLastRequest] = useState(travelerRequest);
  if (travelerRequest !== lastRequest) {
    setLastRequest(travelerRequest);
    if (travelerRequest) {
      setTraveler(travelerRequest);
      setSelected(null);
      setCategory(null);
      setMenuOpen(false);
      setQuery('');
      setSearchOpen(false);
      setSearchFiltersOpen(false);
    }
  }
  // iOS gives the search field its focus back some time after the tab is
  // shown again, and its onFocus would reopen search. So after a new Map tap,
  // blur the field when the tab comes back, and for a moment after, treat a
  // focus as that restore: blur it again instead of opening search.
  // (Keyboard.dismiss() doesn't clear a restored focus; blur() does.)
  const blurSearchOnFocusRef = useRef(false);
  const ignoreSearchFocusUntilRef = useRef(0);
  const searchInputRef = useRef<ComponentRef<typeof TextInput>>(null);
  useEffect(() => {
    if (!travelerRequest) return;
    blurSearchOnFocusRef.current = true;
    // Already the open tab (no focus event coming): blur now
    ignoreSearchFocusUntilRef.current = Date.now() + SEARCH_REFOCUS_WINDOW_MS;
    searchInputRef.current?.blur();
  }, [travelerRequest]);
  useFocusEffect(
    useCallback(() => {
      if (!blurSearchOnFocusRef.current) return;
      blurSearchOnFocusRef.current = false;
      ignoreSearchFocusUntilRef.current = Date.now() + SEARCH_REFOCUS_WINDOW_MS;
      searchInputRef.current?.blur();
      setSearchOpen(false);
    }, []),
  );

  const headerTop = insets.top + Spacing.two;
  const half = Math.round(screenH * 0.52);
  const full = Math.max(half + 1, Math.round(screenH - headerTop - MapTokens.searchBarHeight - Spacing.twelve));
  const snapPoints = useMemo(() => [half, full], [half, full]);

  const mode = selected ? 'detail' : searchOpen || query.trim() ? 'results' : 'idle';
  // Search stays open (text, tab, filters) while a result is opened on top and
  // when a map pin is tapped mid-search; it resets once it's closed.
  const searchActive = isSearchOpen(searchOpen, query);
  const search = useSearch({ query, active: searchActive, centers: { permission, nearMe: userPosition, mapCenter } });
  // Leaving the screen only closes the menus; the search itself stays
  useFocusEffect(
    useCallback(
      () => () => {
        setSearchFiltersOpen(false);
        setMenuOpen(false);
      },
      [],
    ),
  );

  useEffect(() => {
    if (mode === 'idle') sheetHeight.setValue(0);
  }, [mode, sheetHeight]);

  useEffect(() => {
    const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', () =>
      setKeyboardVisible(true),
    );
    const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () =>
      setKeyboardVisible(false),
    );
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  const aspect = screenW / screenH;
  const flyTo = useCallback(
    (c: LatLng, delta: number, leaveRoomForSheet = false) => {
      const center = { latitude: c.latitude - (leaveRoomForSheet ? delta * 0.22 : 0), longitude: c.longitude };
      mapRef.current?.animateToRegion(regionFor(center, delta, aspect), 450);
    },
    [aspect],
  );

  // Start on the user's location if they allow it, else the whole world
  const [mapReady, setMapReady] = useState(false);
  const [userStart, setUserStart] = useState<LatLng | null>(null);
  const centeredOnUserRef = useRef(false);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (cancelled) return;
        setPermission(status === 'granted' ? 'granted' : 'denied');
        if (status !== 'granted') return;
        setLocationOn(true);
        // The last known fix is instant; a fresh one can take a few seconds.
        const pos =
          (await Location.getLastKnownPositionAsync()) ??
          (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
        if (cancelled) return;
        const here = { latitude: pos.coords.latitude, longitude: pos.coords.longitude };
        setUserPosition(here);
        setUserStart(here);
      } catch {
        // Location Services off or the request failed: stay on the world
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Zoom to fit all of the traveler's pins, once per Map button tap
  const fittedRef = useRef<string | null>(null);
  const { extent, loaded: travelerLoaded } = travelerPins;
  useEffect(() => {
    if (!mapReady || !traveler || !travelerLoaded) return;
    const key = `${traveler.userId}:${traveler.at}`;
    if (fittedRef.current === key) return;
    fittedRef.current = key;
    setNearMe(false);
    if (extent) {
      // Their places win over the user's location, even if the fix comes later
      centeredOnUserRef.current = true;
      mapRef.current?.animateToRegion(fitRegion(extent), 450);
    } else {
      // No places anywhere: show the whole world under the empty card. A
      // location fix that comes later still centers on the user.
      mapRef.current?.animateToRegion(WORLD_REGION, 450);
    }
  }, [mapReady, traveler, travelerLoaded, extent]);

  // The map ignores camera moves made before it has loaded, so wait for both
  useEffect(() => {
    if (!mapReady || !userStart || centeredOnUserRef.current) return;
    centeredOnUserRef.current = true;
    flyTo(userStart, USER_DELTA);
    setNearMe(true);
  }, [mapReady, userStart, flyTo]);

  const closeSearch = () => {
    Keyboard.dismiss();
    setQuery('');
    setSearchOpen(false);
    setSearchFiltersOpen(false);
  };

  const openPlace = useCallback(
    (place: SheetPlace) => {
      Keyboard.dismiss();
      setMenuOpen(false);
      const at = place.kind === 'yuji' ? place.location : place.place;
      flyTo(at, PLACE_DELTA, true);
      setSelected(place);
    },
    [flyTo],
  );

  // A Mapbox place may already be on Yuji (posted at, saved or in a bucket):
  // then it's that place's sheet. Otherwise it's a new place, and nothing is
  // stored until someone posts there or saves it.
  const openMapboxPlace = useCallback(
    async (place: MapboxPlace) => {
      const found = await lookupMapboxPlace(place.mapboxId, filters);
      openPlace(found ? { kind: 'yuji', location: found } : { kind: 'new', place });
    },
    [filters, openPlace],
  );

  const onPinPress = useCallback(
    (id: string) => {
      const pin = map.pins.find((p) => (p.kind === 'place' ? p.location.id : p.id) === id);
      if (pin?.kind === 'cluster') {
        mapRef.current?.animateToRegion(regionForBounds(pin.bounds), 450);
        return;
      }
      if (pin?.kind === 'place') {
        openPlace({ kind: 'yuji', location: pin.location });
        return;
      }
      const mapbox = map.newPlaces.find((p) => `mapbox-${p.mapboxId}` === id);
      if (mapbox && !opening) {
        setOpening(true);
        openMapboxPlace(mapbox)
          .catch(() => showToast({ message: 'Couldn’t open that place. Try again.', variant: 'error' }))
          .finally(() => setOpening(false));
      }
    },
    [map.pins, map.newPlaces, openPlace, openMapboxPlace, opening, showToast],
  );

  const openSearchPlace = (place: SearchPlace) => {
    closeSearch();
    openPlace({ kind: 'yuji', location: place });
  };

  const openWorldPlace = async (suggestion: PlaceSuggestion) => {
    if (openingWorldId) return;
    setOpeningWorldId(suggestion.mapboxId);
    try {
      const found = await retrievePlace(suggestion.mapboxId, searchSession);
      if (found.kind !== 'mapbox') return;
      closeSearch();
      // A city or country just moves the map; a point of interest opens its sheet
      if (suggestion.featureType && suggestion.featureType !== 'poi') {
        flyTo(found, deltaForFeature(suggestion.featureType));
        return;
      }
      await openMapboxPlace(found);
    } catch {
      showToast({ message: 'Couldn’t open that place. Try again.', variant: 'error' });
    } finally {
      setOpeningWorldId(null);
      setSearchSession(newSearchSessionToken());
    }
  };

  // Profiles open above the tabs, so Back returns to this search
  const openProfile = (userId: string) => {
    Keyboard.dismiss();
    if (userId === currentUser.id) router.navigate('/profile');
    else router.push({ pathname: '/users/[id]', params: { id: userId } });
  };

  const locationIsOff = () =>
    confirmAction({
      title: 'Location is off',
      confirmLabel: 'Open Settings',
      cancelLabel: 'Not now',
      onConfirm: () => void Linking.openSettings(),
    });

  // Near me, and search's "near me" distance
  const locate = async (forSearch = false) => {
    if (locating) return;
    setLocating(true);
    const fallBack = () => {
      if (forSearch) search.setFilters((f) => ({ ...f, distanceSource: 'mapCenter' }));
    };
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      setPermission(status === 'granted' ? 'granted' : 'denied');
      if (status !== 'granted' || !(await Location.hasServicesEnabledAsync())) {
        fallBack();
        locationIsOff();
        return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      setLocationOn(true);
      setUserPosition({ latitude: pos.coords.latitude, longitude: pos.coords.longitude });
      if (!forSearch) {
        flyTo(pos.coords, USER_DELTA);
        setNearMe(true);
      }
    } catch {
      // The position request failed or timed out. Not an error the person
      // caused, so it's an info toast, not red.
      fallBack();
      showToast({ message: 'Couldn’t find your location', variant: 'info' });
    } finally {
      setLocating(false);
    }
  };

  // The Around card: the visible pins' most common city, and the best places in view
  const topPlaces = useMemo(
    () =>
      map.pins
        .filter((p): p is MapPlacePin => p.kind === 'place')
        .sort(
          (a, b) =>
            (b.rating?.average ?? -1) - (a.rating?.average ?? -1) ||
            (b.rating?.count ?? 0) - (a.rating?.count ?? 0) ||
            b.postCount - a.postCount,
        )
        .slice(0, 3),
    [map.pins],
  );

  const selectedKey = selected ? placeKey(selected) : null;
  const logVisit =
    selected && (selected.kind === 'new' || selected.location.provider === 'mapbox')
      ? () =>
          router.push({
            pathname: '/posts/new',
            params: {
              place: encodeComposerPlace(
                selected.kind === 'new'
                  ? { kind: 'new', place: selected.place }
                  : { kind: 'picked', location: { kind: 'mapbox', location: selected.location } },
              ),
            },
          })
      : undefined;

  return (
    <View
      style={styles.root}
      onLayout={(e) => {
        setScreenH(e.nativeEvent.layout.height);
        setScreenW(e.nativeEvent.layout.width);
      }}>
      <MapView
        ref={mapRef}
        style={StyleSheet.absoluteFill}
        initialRegion={WORLD_REGION}
        customMapStyle={mapStyle}
        mapType={Platform.OS === 'ios' ? 'mutedStandard' : 'standard'}
        showsUserLocation={locationOn}
        showsMyLocationButton={false}
        showsPointsOfInterests={false}
        showsCompass={false}
        toolbarEnabled={false}
        onMapReady={() => setMapReady(true)}
        onPanDrag={() => setNearMe(false)}
        onRegionChangeComplete={(r: Region) => {
          setRegion(r);
          setMapCenter({ latitude: r.latitude, longitude: r.longitude });
        }}
        onPress={(e) => {
          if (e.nativeEvent.action === 'marker-press') return;
          Keyboard.dismiss();
          setMenuOpen(false);
          setSelected(null);
        }}>
        {map.pins.map((pin) => {
          if (pin.kind === 'cluster') {
            return (
              <MapPin
                key={`cluster-${pin.id}`}
                id={pin.id}
                coordinate={pin}
                pin={{ kind: 'cluster', count: pin.locationCount }}
                accessibilityLabel={`${pin.locationCount} places. Zoom in`}
                onPress={onPinPress}
              />
            );
          }
          const { location } = pin;
          const isSelected = selectedKey === location.id;
          return (
            <MapPin
              // Remount on selection so iOS doesn't keep the old pin "selected" and ignore the next tap
              key={`${location.id}-${isSelected ? 'on' : 'off'}`}
              id={location.id}
              coordinate={location}
              pin={
                isSelected
                  ? { kind: 'selected', name: location.name }
                  : pin.rating
                    ? { kind: 'rated', name: location.name, rating: pin.rating.average }
                    : { kind: 'unrated', name: location.name }
              }
              accessibilityLabel={
                pin.rating
                  ? `${location.name}, rated ${pin.rating.average.toFixed(1)}`
                  : `${location.name}, no ratings yet`
              }
              onPress={onPinPress}
            />
          );
        })}
        {map.newPlaces.map((place) => {
          const id = `mapbox-${place.mapboxId}`;
          return (
            <MapPin
              key={`${id}-${selectedKey === id ? 'on' : 'off'}`}
              id={id}
              coordinate={place}
              pin={selectedKey === id ? { kind: 'selected', name: place.name } : { kind: 'unrated', name: place.name }}
              accessibilityLabel={`${place.name}, not on Yuji yet`}
              onPress={onPinPress}
            />
          );
        })}
        {/* A place opened from search that has no pin in view */}
        {selected &&
        !map.pins.some((p) => p.kind === 'place' && p.location.id === selectedKey) &&
        !map.newPlaces.some((p) => `mapbox-${p.mapboxId}` === selectedKey) ? (
          <MapPin
            key={`search-${selectedKey}`}
            id={selectedKey ?? ''}
            coordinate={selected.kind === 'yuji' ? selected.location : selected.place}
            pin={{ kind: 'selected', name: selected.kind === 'yuji' ? selected.location.name : selected.place.name }}
            accessibilityLabel={selected.kind === 'yuji' ? selected.location.name : selected.place.name}
            onPress={() => undefined}
          />
        ) : null}
      </MapView>

      {mode === 'idle' && !(travelerId && travelerPins.empty) && (
        <View style={styles.idleStack} pointerEvents="box-none">
          <AroundCard
            title={aroundTitle(map.pins)}
            subtitle={aroundSubtitle(
              travelerId ? (isOwnMap ? 'me' : { name: travelerName ?? '…' }) : audience,
              category,
              map.totals,
            )}
            places={topPlaces}
            emptyText={travelerId ? 'Nothing logged here yet. Try zooming out.' : undefined}
            onSelect={(pin) => openPlace({ kind: 'yuji', location: pin.location })}
          />
        </View>
      )}

      {mode !== 'idle' && (
        <Sheet
          height={sheetHeight}
          snapPoints={snapPoints}
          snapIndex={mode === 'results' && keyboardVisible ? 1 : 0}
          contentKey={selectedKey ?? 'results'}
          onDismiss={() => {
            if (selected) setSelected(null);
            else closeSearch();
          }}
          footer={selected && logVisit ? <PlaceActions onLogVisit={logVisit} /> : undefined}>
          {selected ? (
            <PlaceSheetBody
              key={selectedKey}
              place={selected}
              filters={filters}
              onClose={() => setSelected(null)}
              onShowEveryone={
                travelerId
                  ? () => {
                      setTraveler(null);
                      setAudience('everyone');
                    }
                  : undefined
              }
            />
          ) : (
            <SearchResultsPanel
              search={search}
              onFilters={() => {
                Keyboard.dismiss();
                setSearchFiltersOpen(true);
              }}
              filtersOpen={searchFiltersOpen}
              onPlace={openSearchPlace}
              onProfile={openProfile}
              onTrip={(trip) => {
                if (trip.id.startsWith('search-trip-')) setPreviewContent({ trip });
                else router.push({ pathname: '/trips/[id]', params: { id: trip.id } });
              }}
              onPost={(post) => setPreviewContent({ post })}
              world={{
                places: world.suggestions,
                searching: world.searching,
                openingId: openingWorldId,
                onPress: (pl) => void openWorldPlace(pl),
              }}
            />
          )}
        </Sheet>
      )}

      <MapTop
        top={headerTop}
        query={query}
        onChangeQuery={(t) => {
          setQuery(t);
          setSearchOpen(true);
          setSelected(null);
          setMenuOpen(false);
        }}
        searchInputRef={searchInputRef}
        onFocusSearch={() => {
          if (Date.now() < ignoreSearchFocusUntilRef.current) {
            searchInputRef.current?.blur();
            return;
          }
          setSearchOpen(true);
          setMenuOpen(false);
        }}
        showChips={mode !== 'results'}
        audience={audience}
        // Audience doesn't apply to one person's places
        showAudience={!travelerId}
        menuOpen={menuOpen}
        onToggleMenu={() => setMenuOpen((open) => !open)}
        onAudience={(next) => {
          setAudience(next);
          setMenuOpen(false);
        }}
        nearMe={nearMe}
        onNearMe={() => void locate()}
        category={category}
        onCategory={setCategory}
        below={
          traveler ? (
            <>
              <PersonFilterChip
                label={travelerName ? travelerChipLabel(travelerName, isOwnMap) : 'Showing their places'}
                name={travelerName ?? ''}
                avatarUrl={travelerProfile.data?.avatarUrl ?? null}
                onClear={() => setTraveler(null)}
              />
              {travelerPins.empty && mode === 'idle' ? (
                <TravelerEmptyCard {...travelerEmptyCopy(travelerName, isOwnMap)} />
              ) : null}
            </>
          ) : null
        }
      />

      <SearchFiltersSheet
        visible={searchFiltersOpen && searchActive}
        onClose={() => setSearchFiltersOpen(false)}
        tab={search.tab}
        value={search.filters}
        onChange={search.setFilters}
        centers={{ permission, nearMe: userPosition, mapCenter }}
        locating={locating}
        onRequestLocation={() => {
          void locate(true);
        }}
      />
      <BottomSheet visible={previewContent !== null} onClose={() => setPreviewContent(null)} title="Search result">
        <ScrollView>
          {previewContent &&
            ('trip' in previewContent ? <TripCard trip={previewContent.trip} /> : <PostCard post={previewContent.post} />)}
          {previewContent && 'post' in previewContent && !previewContent.post.tripId.startsWith('search-trip-') && (
            <Button
              title="View trip"
              onPress={() => {
                const { tripId: id, visitedOn: day } = previewContent.post;
                setPreviewContent(null);
                router.push({ pathname: '/trips/[id]', params: { id, day } });
              }}
            />
          )}
        </ScrollView>
      </BottomSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.light.backgroundElement },
  idleStack: { position: 'absolute', left: Spacing.three, right: Spacing.three, bottom: Spacing.three },
});

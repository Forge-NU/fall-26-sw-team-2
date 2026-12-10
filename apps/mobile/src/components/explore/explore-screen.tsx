import { useQuery } from '@tanstack/react-query';
import * as Location from 'expo-location';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { Keyboard, Platform, StyleSheet, TextInput, View } from 'react-native';
import MapView, { type Region } from 'react-native-maps';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSharedValue } from 'react-native-reanimated';
import type {
  LocationCategory,
  MapAudience,
  MapPlacePin,
  PlaceSuggestion,
  SearchPlace,
} from 'shared-types';

import { getPlaceDetails, type ProviderPlace } from '@/api/locations';
import { PlaceAttribution } from '@/components/location/place-attribution';
import { getLocationDetail, lookupPlace, type MapFilters } from '@/api/map';
import { getMyProfile, getProfile } from '@/api/profiles';
import { queryKeys } from '@/api/query-keys';
import { AroundCard, PersonFilterChip, TravelerEmptyCard } from '@/components/explore/map-cards';
import { googleMap, mapProvider } from '@/components/explore/map-provider';
import { mapStyle } from '@/components/explore/map-style';
import { MapTop } from '@/components/explore/map-top';
import { PlaceActions, PlaceSheetBody, type SheetPlace } from '@/components/explore/place-sheet';
import { MapPin } from '@/components/explore/rating-pin';
import { Sheet } from '@/components/explore/sheet';
import { SearchFiltersSheet } from '@/components/search/search-filters-sheet';
import { SearchResultsPanel } from '@/components/search/search-results-panel';
import { useToast } from '@/components/ui/toast-provider';
import { MapTokens } from '@/constants/map-tokens';
import { Colors, Spacing } from '@/constants/theme';
import { useMapPins, useTravelerPins } from '@/hooks/use-map-pins';
import { usePlaceSearch } from '@/hooks/use-place-search';
import { useOpenProfile } from '@/hooks/use-open-profile';
import { useSearch } from '@/hooks/use-search';
import { showPermissionAlert } from '@/lib/permission-alert';
import { encodeComposerPlace } from '@/lib/composer-place';
import { useCurrentUser } from '@/lib/current-user';
import {
  aroundSubtitle,
  aroundTitle,
  DEFAULT_AUDIENCE,
  deltaForFeature,
  fitRegion,
  regionForBounds,
  regionToBounds,
  roundBounds,
  travelerChipLabel,
  travelerEmptyCopy,
  WORLD_REGION,
  type LatLng,
  type MapRegion,
} from '@/lib/map/live-map';
import { regionFor } from '@/lib/map-zoom';
import { isSearchOpen } from '@/lib/search/search-view';

// How far in to zoom on the user, and on a place when its sheet opens
const USER_DELTA = 0.02;
const PLACE_DELTA = 0.014;
// How long after a Map tap brings the tab back a search focus counts as iOS
// restoring it, not the user tapping the field
const SEARCH_REFOCUS_WINDOW_MS = 800;

const placeKey = (place: SheetPlace) => (place.kind === 'yuji' ? place.location.id : newPlaceKey(place.place));
const newPlaceKey = (place: Pick<ProviderPlace, 'placeId'>) => `new-${place.placeId}`;
// Cities and countries listed under the points of interest in search
const MAX_AREA_RESULTS = 3;

/**
 * A profile's Map button (MAP-4 #95): show only this person's places. `at`
 * changes on every tap, so tapping it again after clearing the chip applies it
 * again.
 */
export type TravelerRequest = { userId: string; at: string };

/** The Maps tab on live data (MAP-3 #47, docs/architecture/map.md) */
export default function ExploreScreen({
  travelerRequest = null,
  savedPlaceRequest = null,
}: {
  /** Memoized by the caller: a new object means a new tap */
  travelerRequest?: TravelerRequest | null;
  savedPlaceRequest?: { id: string; at: string } | null;
}) {
  const insets = useSafeAreaInsets();
  const { showToast } = useToast();
  const currentUser = useCurrentUser();
  const mapRef = useRef<MapView>(null);
  const sheetHeight = useSharedValue(0);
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

  // Location: the blue dot and Near me
  const [locationOn, setLocationOn] = useState(false);
  const [nearMe, setNearMe] = useState(false);
  const [locating, setLocating] = useState(false);

  // Search
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  // The Filters sheet, and whether it opens on the calendar (Trips' Dates button)
  const [searchFiltersOpen, setSearchFiltersOpen] = useState(false);
  const [filtersOnDates, setFiltersOnDates] = useState(false);
  // Real-world places from search (LOC-4), shown under the app's own results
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
  // The idle card stack's height, so Google's logo can sit above it
  const [idleStackH, setIdleStackH] = useState(0);

  const mode = selected ? 'detail' : searchOpen || query.trim() ? 'results' : 'idle';
  // Search stays open (text, tab, filters) while a result is opened on top and
  // when a map pin is tapped mid-search; it resets once it's closed.
  const searchActive = isSearchOpen(searchOpen, query);
  const search = useSearch({ query, active: searchActive });
  // Points of interest in the map's viewport (LOC-4), only the chip's
  // category when one is on. Without a chip, cities and countries too, so a
  // search can move the map somewhere else.
  const searchCategory = search.filters.category ?? undefined;
  const searchBox = useMemo(() => ({ kind: 'box' as const, bounds: roundBounds(regionToBounds(region)) }), [region]);
  const worldPois = usePlaceSearch(query, { category: searchCategory, area: searchBox });
  const worldAreas = usePlaceSearch(searchCategory ? '' : query, { scope: 'area' });
  const world = {
    suggestions: [...worldPois.suggestions, ...worldAreas.suggestions.slice(0, MAX_AREA_RESULTS)],
    searching: worldPois.searching || worldAreas.searching,
  };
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

  // Google requires its logo to stay visible (LOC-10 #265). Padding the map's
  // bottom by the card or the sheet's resting height moves the logo above it;
  // Google also centres the camera in what's left, so a place opened in the
  // sheet lands above it without flyTo's offset.
  const mapPadding = useMemo(() => {
    if (!googleMap) return undefined;
    const bottom = mode === 'idle' ? (idleStackH > 0 ? idleStackH + Spacing.three : 0) : half;
    return { top: 0, right: 0, bottom, left: 0 };
  }, [mode, idleStackH, half]);

  useEffect(() => {
    if (mode === 'idle') sheetHeight.set(0);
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
      // Google's map already centres above the sheet (mapPadding)
      const offset = leaveRoomForSheet && !googleMap ? delta * 0.22 : 0;
      const center = { latitude: c.latitude - offset, longitude: c.longitude };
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
        if (status !== 'granted') { showPermissionAlert('location'); return; }
        setLocationOn(true);
        // The last known fix is instant; a fresh one can take a few seconds.
        const pos =
          (await Location.getLastKnownPositionAsync()) ??
          (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
        if (cancelled) return;
        const here = { latitude: pos.coords.latitude, longitude: pos.coords.longitude };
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
      // A Google place whose coordinates expired (LOC-7) opens without moving the map
      if (at.latitude !== null && at.longitude !== null) {
        flyTo({ latitude: at.latitude, longitude: at.longitude }, PLACE_DELTA, true);
      }
      setSelected(place);
    },
    [flyTo],
  );

  // A place from search may already be on Yuji (posted at, saved or in a bucket):
  // then it's that place's sheet. Otherwise it's a new place, and nothing is
  // stored until someone posts there or saves it.
  const openNewPlace = useCallback(
    async (place: ProviderPlace) => {
      const found = await lookupPlace(place.placeId, filters);
      openPlace(found ? { kind: 'yuji', location: found } : { kind: 'new', place });
    },
    [filters, openPlace],
  );

  useEffect(() => {
    if (!savedPlaceRequest || !mapReady) return;
    let cancelled = false;
    void getLocationDetail(savedPlaceRequest.id, { audience: 'everyone', category: null })
      .then(location => {
        if (cancelled) return;
        setTraveler(null);
        setAudience('everyone');
        setCategory(null);
        setQuery('');
        setSearchOpen(false);
        setSearchFiltersOpen(false);
        centeredOnUserRef.current = true;
        openPlace({ kind: 'yuji', location });
      })
      .catch(() => { if (!cancelled) showToast({ message: "Couldn't open that place. Try again.", variant: 'error' }); });
    return () => { cancelled = true; };
  }, [savedPlaceRequest, mapReady, openPlace, showToast]);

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
      const place = map.newPlaces.find((p) => newPlaceKey(p) === id);
      if (place && !opening) {
        setOpening(true);
        openNewPlace(place)
          .catch(() => showToast({ message: 'Couldn’t open that place. Try again.', variant: 'error' }))
          .finally(() => setOpening(false));
      }
    },
    [map.pins, map.newPlaces, openPlace, openNewPlace, opening, showToast],
  );

  const openSearchPlace = (place: SearchPlace) => {
    closeSearch();
    openPlace({ kind: 'yuji', location: place });
  };

  const openWorldPlace = async (suggestion: PlaceSuggestion) => {
    if (openingWorldId) return;
    setOpeningWorldId(suggestion.placeId);
    try {
      const found = await getPlaceDetails(
        suggestion.placeId,
        suggestion.featureType === 'poi' ? worldPois.sessionToken : undefined,
      );
      if (suggestion.featureType === 'poi') worldPois.endSession();
      closeSearch();
      // A city or country just moves the map; a point of interest opens its sheet
      if (suggestion.featureType && suggestion.featureType !== 'poi') {
        flyTo(found, deltaForFeature(suggestion.featureType));
        return;
      }
      await openNewPlace(found);
    } catch {
      showToast({ message: 'Couldn’t open that place. Try again.', variant: 'error' });
    } finally {
      setOpeningWorldId(null);
    }
  };

  // Profiles open above the tabs, so Back returns to this search
  const openUserProfile = useOpenProfile();
  const openProfile = (userId: string) => {
    Keyboard.dismiss();
    openUserProfile(userId);
  };

  const locationIsOff = () => showPermissionAlert('location');

  // Near me
  const locate = async () => {
    if (locating) return;
    setLocating(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted' || !(await Location.hasServicesEnabledAsync())) {
        locationIsOff();
        return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      setLocationOn(true);
      flyTo(pos.coords, USER_DELTA);
      setNearMe(true);
    } catch {
      // The position request failed or timed out. Not an error the person
      // caused, so it's an info toast, not red.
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
  const selectedAt = selected ? (selected.kind === 'yuji' ? selected.location : selected.place) : null;
  const selectedPoint =
    selectedAt && selectedAt.latitude !== null && selectedAt.longitude !== null
      ? { latitude: selectedAt.latitude, longitude: selectedAt.longitude }
      : null;
  const logVisit =
    selected && (selected.kind === 'new' || selected.location.provider !== 'custom')
      ? () =>
          router.push({
            pathname: '/posts/new',
            params: {
              place: encodeComposerPlace(
                selected.kind === 'new'
                  ? { kind: 'new', place: selected.place }
                  : { kind: 'picked', location: { kind: 'place', location: selected.location } },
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
        provider={mapProvider}
        mapPadding={mapPadding}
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
          const id = newPlaceKey(place);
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
        {selectedPoint &&
        !map.pins.some((p) => p.kind === 'place' && p.location.id === selectedKey) &&
        !map.newPlaces.some((p) => newPlaceKey(p) === selectedKey) ? (
          <MapPin
            key={`search-${selectedKey}`}
            id={selectedKey ?? ''}
            coordinate={selectedPoint}
            pin={{ kind: 'selected', name: selectedAt?.name ?? '' }}
            accessibilityLabel={selectedAt?.name ?? ''}
            onPress={() => undefined}
          />
        ) : null}
      </MapView>

      {mode === 'idle' && !(travelerId && travelerPins.empty) && (
        <View
          style={styles.idleStack}
          pointerEvents="box-none"
          onLayout={(e) => setIdleStackH(Math.round(e.nativeEvent.layout.height))}>
          {/* Credit for the category chip's places from search (LOC-4) */}
          {map.newPlaces.length > 0 ? <PlaceAttribution sources={['google']} style={styles.mapAttribution} /> : null}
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
              onFilters={(options) => {
                Keyboard.dismiss();
                setFiltersOnDates(options?.dates ?? false);
                setSearchFiltersOpen(true);
              }}
              filtersOpen={searchFiltersOpen}
              onPlace={openSearchPlace}
              onProfile={openProfile}
              // Trips and posts open above the tabs, so Back returns to this search
              onTrip={(trip) => router.push({ pathname: '/trips/[id]', params: { id: trip.id } })}
              onPost={(post) => router.push({ pathname: '/posts/[id]', params: { id: post.id } })}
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
        openDates={filtersOnDates}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.light.backgroundElement },
  idleStack: { position: 'absolute', left: Spacing.three, right: Spacing.three, bottom: Spacing.three },
  mapAttribution: { alignSelf: 'center', paddingHorizontal: Spacing.two, borderRadius: Spacing.two, backgroundColor: Colors.light.background, opacity: 0.9 },
});

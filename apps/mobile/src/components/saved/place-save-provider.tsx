import { skipToken, useQuery, useQueryClient } from '@tanstack/react-query';
import { placeResolveRequest, resolveLocation, type ProviderPlace } from '@/api/locations';
import { getMockMode } from '@/api/mock';
import { mockRememberPlace } from '@/api/places';
import { showToast } from '@/lib/toast';
import { createContext, useContext, useState, type ReactNode } from 'react';
import type { LocationResponse } from 'shared-types';

import { Keyboard } from 'react-native';
import { PlaceSave } from '@/components/ui/place-save';
import { placeKeys, type SaveState } from '@/lib/places/save-state';
import { SavePlaceSheet } from './save-place-sheet';

const SavePlaceContext = createContext<(place: LocationResponse) => void>(
  () => {
    throw new Error('PlaceSaveProvider missing');
  },
);
export function PlaceSaveProvider({ children }: { children: ReactNode }) {
  const [place, setPlace] = useState<LocationResponse | null>(null);
  // The sheet stays mounted after closing until it has slid away
  const [open, setOpen] = useState(false);
  return (
    <SavePlaceContext.Provider
      value={(place) => {
        Keyboard.dismiss();
        if (getMockMode() === 'all') mockRememberPlace(place);
        setPlace(place);
        setOpen(true);
      }}>
      {children}
      {place && (
        <SavePlaceSheet
          key={place.id}
          place={place}
          visible={open}
          onClose={() => setOpen(false)}
          onClosed={() => setPlace((current) => (open ? current : null))}
        />
      )}
    </SavePlaceContext.Provider>
  );
}

/** Reads the flag supplied with the location; no request for each + button. */
export function LocationSave({ place }: { place: LocationResponse }) {
  const open = useContext(SavePlaceContext);
  const state = useQuery<SaveState>({
    queryKey: placeKeys.state(place.id),
    queryFn: skipToken,
  });
  if (place.provider === 'custom') return null;
  return (
    <PlaceSave
      saved={state.data?.saved ?? place.savedByMe ?? false}
      placeName={place.name}
      onPress={() => open(place)}
    />
  );
}

/** Resolve a place from search only when tapped, before saving its real ID. */
export function NewPlaceSave({ place }: { place: ProviderPlace }) {
  const open = useContext(SavePlaceContext);
  const [pending, setPending] = useState(false);
  const client = useQueryClient();
  const resolvedKey = ['resolved-save-place', place.placeId];
  const resolved = useQuery<LocationResponse>({
    queryKey: resolvedKey,
    queryFn: skipToken,
  });
  if (resolved.data) return <LocationSave place={resolved.data} />;
  return (
    <PlaceSave
      saved={false}
      placeName={place.name}
      disabled={pending}
      onPress={() => {
        if (pending) return;
        setPending(true);
        void resolveLocation(placeResolveRequest(place))
          .then((result) => {
            if (result.kind === 'place') {
              client.setQueryData(resolvedKey, result.location);
              open(result.location);
            }
          })
          .catch(() =>
            showToast({
              message: "Couldn't open save options. Try again.",
              variant: 'error',
            }),
          )
          .finally(() => setPending(false));
      }}
    />
  );
}

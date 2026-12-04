import { getLocationDetail } from '@/api/map';
import { getMockMode } from '@/api/mock';
import { getPlaceSavedIn } from '@/api/bucket';
import { savePlace, unsavePlace } from '@/api/places';
import { queryClient } from '@/lib/query-client';
import { showToast } from '@/lib/toast';
import { createPlaceSaveActions } from './save-state';

export const placeSaveActions = createPlaceSaveActions(
  queryClient,
  {
    save: savePlace,
    unsave: unsavePlace,
    readFlag: async (id) => {
      if (getMockMode() === 'all') {
        const state = await getPlaceSavedIn(id);
        return state.savedByMe || state.trips.some((trip) => trip.inBucket);
      }
      return Boolean(
        (await getLocationDetail(id, { audience: 'everyone', category: null }))
          .savedByMe,
      );
    },
  },
  {
    failure: () => {
      showToast({
        message: "Couldn't update this place. Try again.",
        variant: 'error',
      });
    },
    removed: (name, undo) => {
      showToast({
        message: `Removed ${name}`,
        placement: 'bottom',
        action: { label: 'Undo', onPress: undo },
      });
    },
  },
);

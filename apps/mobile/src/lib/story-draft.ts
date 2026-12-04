import type { CreateStoryRequest } from 'shared-types';

import { toLocationFields, type PickedLocation } from '@/components/location/location-picker';
import type { PickedPhoto } from '@/lib/media/pick-photo';

export const STORY_TEXT_MAX = 200;

// What #86's LocationPicker returns: a place from search, a dropped pin (#94) or a custom name
export type StoryLocation = PickedLocation;

// What the composer hands to the upload queue. A story with a trip always
// stays on it (#162), so there's nothing else to choose.
export type StoryDraft = {
  photo: PickedPhoto; // already prepared (resized, JPEG)
  text: string;
  location: StoryLocation | null;
  tripId: string | null;
  storyDate: string; // YYYY-MM-DD
};

export function toCreateStoryRequest(
  draft: StoryDraft,
  s3Key: string,
  today: string,
): CreateStoryRequest {
  const text = draft.text.trim();
  const request: CreateStoryRequest = {
    s3Key,
    date: today,
    ...(draft.location && toLocationFields(draft.location)),
  };

  if (text) request.text = text;
  if (draft.tripId) {
    request.tripId = draft.tripId;
    // Without a trip the server only accepts today, which is its default
    request.storyDate = draft.storyDate;
  }
  return request;
}

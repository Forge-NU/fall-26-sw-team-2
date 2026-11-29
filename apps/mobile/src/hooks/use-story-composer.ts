import { useRef, useState } from 'react';
import type { TripResponse } from 'shared-types';

import { useActiveTrips } from '@/hooks/use-active-trips';
import { choosePhoto, takePhoto, type PickedPhoto } from '@/lib/media/pick-photo';
import { preparePhoto } from '@/lib/media/prepare-photo';
import { STORY_TEXT_MAX, type StoryLocation } from '@/lib/story-draft';
import { postStory } from '@/lib/story-upload-queue';
import { isActiveTrip } from '@/lib/trips';
import { isDateWithin } from '@/utils/local-date';

export type PhotoStatus = 'idle' | 'preparing' | 'denied' | 'failed';

// Until the user picks, the trip follows the suggested one (which loads async)
type TripChoice = { kind: 'suggested' } | { kind: 'trip'; id: string } | { kind: 'none' };

// State and actions for the post-story screen. The screen only renders this.
// A story with a trip always stays on it (#162), so there's no "Add to trip".
export function useStoryComposer() {
  const activeTrips = useActiveTrips();

  const [photo, setPhoto] = useState<PickedPhoto | null>(null);
  const [photoStatus, setPhotoStatus] = useState<PhotoStatus>('idle');
  const [text, setText] = useState('');
  // What #86's LocationPicker takes as value/onChange
  const [location, setLocation] = useState<StoryLocation | null>(null);
  const [tripChoice, setTripChoice] = useState<TripChoice>({ kind: 'suggested' });
  // null means today
  const [storyDateChoice, setStoryDateChoice] = useState<string | null>(null);
  // A second tap can land before the re-render that disables the button, so
  // the ref blocks it and the state drives the UI
  const postedRef = useRef(false);
  const [posting, setPosting] = useState(false);

  const trip =
    tripChoice.kind === 'suggested'
      ? activeTrips.suggestedTrip
      : tripChoice.kind === 'trip'
        ? (activeTrips.trips.find((t) => t.id === tripChoice.id) ?? null)
        : null;

  // Any day of the linked trip, including future ones. Without a trip, or if
  // the picked day isn't in the newly linked trip, it falls back to today.
  const storyDateRange = trip ? { start: trip.startDate, end: trip.endDate } : null;
  const storyDate =
    storyDateRange &&
    storyDateChoice &&
    isDateWithin(storyDateChoice, storyDateRange.start, storyDateRange.end)
      ? storyDateChoice
      : activeTrips.today;

  const canPost =
    photo !== null &&
    photoStatus !== 'preparing' &&
    !posting &&
    text.trim().length <= STORY_TEXT_MAX;

  async function pickPhoto(
    source: 'camera' | 'library',
  ): Promise<'picked' | 'canceled' | 'denied' | 'failed'> {
    const result = source === 'camera' ? await takePhoto() : await choosePhoto();
    if (result.status === 'canceled') return 'canceled';
    if (result.status === 'denied') {
      setPhotoStatus('denied');
      return 'denied';
    }

    setPhotoStatus('preparing');
    try {
      setPhoto(await preparePhoto(result.photo));
      setPhotoStatus('idle');
      return 'picked';
    } catch {
      setPhotoStatus('failed');
      return 'failed';
    }
  }

  function selectTrip(tripId: string | null) {
    setTripChoice(tripId ? { kind: 'trip', id: tripId } : { kind: 'none' });
  }

  function setStoryDate(date: string) {
    if (storyDateRange && isDateWithin(date, storyDateRange.start, storyDateRange.end)) {
      setStoryDateChoice(date);
    }
  }

  /**
   * A trip just made in the New trip sheet. Stories only go on trips happening
   * today, so it's picked only if it's active; returns whether it was.
   */
  function adoptNewTrip(created: TripResponse): boolean {
    if (!isActiveTrip(created, activeTrips.today)) return false;
    activeTrips.addTrip(created);
    setTripChoice({ kind: 'trip', id: created.id });
    return true;
  }

  // Hands the story to the upload queue, once. Returns false if there's
  // nothing to post or it was already posted.
  function post(): boolean {
    if (postedRef.current || !photo || !canPost) return false;
    postedRef.current = true;
    setPosting(true);
    postStory({ photo, text, location, tripId: trip?.id ?? null, storyDate });
    return true;
  }

  return {
    today: activeTrips.today,
    photo,
    photoStatus,
    pickPhoto,
    text,
    setText,
    textMax: STORY_TEXT_MAX,
    location,
    setLocation,
    trips: activeTrips.trips,
    tripsLoading: activeTrips.loading,
    tripsError: activeTrips.error,
    reloadTrips: activeTrips.reload,
    trip,
    selectTrip,
    adoptNewTrip,
    storyDate,
    // null when there's no trip: the screen hides the date row
    storyDateRange,
    setStoryDate,
    canPost,
    posting,
    post,
  };
}

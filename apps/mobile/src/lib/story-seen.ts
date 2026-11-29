// Which stories this device has opened, so the stories bar can show a seen
// (grey) ring instead of an unseen (coral) one (#27 FEED-2). Kept on the
// device only: the API doesn't track viewers (docs/architecture/stories.md),
// so a story opened on another phone still shows as unseen here.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';
import type { StoryGroup, StoryResponse } from 'shared-types';

const STORAGE_KEY = 'yuji.seen-stories.v1';

// Story id → when it expires (ms), so expired ones can be dropped
let seen = new Map<string, number>();
const listeners = new Set<() => void>();
// Saving waits for the stored list to load, so a story seen in the first
// moment after launch can't overwrite it
let loaded = false;
let unsaved = false;

function emit() {
  for (const listener of listeners) listener();
}

// Loaded once at startup. Until it finishes every story reads as unseen,
// which only lasts a moment. Storage can fail (or be empty); that's fine.
void (async () => {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const now = Date.now();
    const stored = Object.entries(JSON.parse(raw) as Record<string, number>).filter(
      ([, expiresAt]) => expiresAt > now,
    );
    seen = new Map([...stored, ...seen]);
    emit();
  } catch {
    // Starts empty
  } finally {
    loaded = true;
    // Anything seen while it loaded, now merged with what was stored
    if (unsaved) save();
  }
})();

function save() {
  if (!loaded) {
    unsaved = true;
    return;
  }
  unsaved = false;
  AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(seen))).catch(() => {});
}

/** Called by the viewer when a story is shown. */
export function markStorySeen(story: Pick<StoryResponse, 'id' | 'expiresAt'>) {
  if (seen.has(story.id)) return;
  const now = Date.now();
  // A new Map each time: React holds the old one as its snapshot
  const next = new Map(seen);
  // Expired stories don't show in the bar, so they needn't be remembered
  for (const [id, expiresAt] of next) if (expiresAt <= now) next.delete(id);
  seen = next.set(story.id, new Date(story.expiresAt).getTime());
  emit();
  save();
}

/** A group is seen once every story in it has been opened on this device. */
export function isGroupSeen(group: Pick<StoryGroup, 'stories'>, seenIds: ReadonlyMap<string, number>): boolean {
  return group.stories.length > 0 && group.stories.every((story) => seenIds.has(story.id));
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The seen story ids, re-rendering when one is added. */
export function useSeenStories(): ReadonlyMap<string, number> {
  return useSyncExternalStore(subscribe, () => seen);
}

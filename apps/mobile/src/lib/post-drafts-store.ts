// The storage behind post drafts (lib/post-drafts.ts), kept free of React
// Native so it can be tested in node. Drafts are stored per account (#184), so
// one account's drafts never show for the next person to sign in on the phone.
import type { PickedLocation } from '@/lib/picked-location';
import { getSessionUserId, onSessionUserChange } from '@/lib/session';

export type DraftPhoto = {
  uri: string; // local JPEG, already resized
  width: number;
  height: number;
  s3Key: string | null; // set once this photo has uploaded
};

export type PostDraft = {
  id: string;
  tripId: string;
  visitedOn: string;
  caption: string;
  location: PickedLocation | null;
  /** 1-5 stars for the place, only with a place from search. Missing on drafts saved before RATE-2. */
  rating?: number | null;
  photos: DraftPhoto[];
  status: 'uploading' | 'failed';
  error: string | null;
  updatedAt: string;
};

export type KeyValueStorage = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
};

type Listener = (drafts: PostDraft[]) => void;

// Before #184 every account shared this key. There's no telling whose drafts
// it holds, so it's deleted rather than handed to whoever signs in next.
export const LEGACY_DRAFTS_KEY = 'yuji.post-drafts.v1';

export function draftsKey(userId: string): string {
  return `yuji.post-drafts.v2.${userId}`;
}

export function createDraftStore(storage: KeyValueStorage) {
  const listeners = new Set<Listener>();
  const caches = new Map<string, PostDraft[]>();
  let legacyRemoved = false;

  async function readAll(userId: string | null): Promise<PostDraft[]> {
    if (!userId) return [];
    if (!legacyRemoved) {
      legacyRemoved = true;
      void storage.removeItem(LEGACY_DRAFTS_KEY).catch(() => {});
    }
    const cached = caches.get(userId);
    if (cached) return cached;
    let drafts: PostDraft[];
    try {
      const raw = await storage.getItem(draftsKey(userId));
      drafts = raw ? (JSON.parse(raw) as PostDraft[]) : [];
    } catch {
      drafts = [];
    }
    // Another call may have read or written while this one waited
    const existing = caches.get(userId);
    if (existing) return existing;
    caches.set(userId, drafts);
    return drafts;
  }

  function emit(userId: string, drafts: PostDraft[]) {
    // Only the signed-in account's drafts are shown
    if (userId !== getSessionUserId()) return;
    for (const listener of listeners) listener(drafts);
  }

  async function writeAll(userId: string, drafts: PostDraft[]): Promise<void> {
    caches.set(userId, drafts);
    emit(userId, drafts);
    await storage.setItem(draftsKey(userId), JSON.stringify(drafts));
  }

  function owner(userId: string | null | undefined): string {
    const id = userId === undefined ? getSessionUserId() : userId;
    if (!id) throw new Error('Not signed in');
    return id;
  }

  // Show the new account's drafts (or none, signed out) as soon as it changes
  onSessionUserChange((userId) => {
    if (!userId) {
      for (const listener of listeners) listener([]);
      return;
    }
    void readAll(userId).then((drafts) => emit(userId, drafts));
  });

  return {
    /** The signed-in account's drafts. None when signed out. */
    listDrafts: () => readAll(getSessionUserId()),

    getDraft: async (id: string) =>
      (await readAll(getSessionUserId())).find((draft) => draft.id === id) ?? null,

    /**
     * Saves to the signed-in account, or to `userId` when given. An upload that
     * outlives its session passes the account it started on, so the draft
     * stays with that account.
     */
    saveDraft: async (draft: PostDraft, userId?: string | null) => {
      const id = owner(userId);
      const drafts = await readAll(id);
      const next = { ...draft, updatedAt: new Date().toISOString() };
      await writeAll(id, [...drafts.filter((d) => d.id !== draft.id), next]);
    },

    deleteDraft: async (draftId: string, userId?: string | null) => {
      const id = owner(userId);
      const drafts = await readAll(id);
      await writeAll(
        id,
        drafts.filter((d) => d.id !== draftId),
      );
    },

    /** Calls `listener` with the signed-in account's drafts now and on every change. */
    subscribeToDrafts: (listener: Listener): (() => void) => {
      listeners.add(listener);
      const userId = getSessionUserId();
      void readAll(userId).then((drafts) => {
        if (listeners.has(listener) && userId === getSessionUserId()) listener(drafts);
      });
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

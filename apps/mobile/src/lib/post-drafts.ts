// Local drafts for the post composer. DOC-1: a post isn't created until every
// upload succeeds, and a failed upload keeps the post as a local draft with Retry.
// Stored per account (#184); see lib/post-drafts-store.ts.
import AsyncStorage from '@react-native-async-storage/async-storage';

import { createDraftStore } from '@/lib/post-drafts-store';

export type { DraftPhoto, PostDraft } from '@/lib/post-drafts-store';

export function newDraftId(): string {
  return `draft-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export const { listDrafts, getDraft, saveDraft, deleteDraft, subscribeToDrafts } =
  createDraftStore(AsyncStorage);

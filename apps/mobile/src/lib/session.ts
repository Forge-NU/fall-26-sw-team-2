// Who is signed in, for code outside React that keeps per-account state: post
// drafts, the story upload queue (#184). AuthGate sets it whenever the
// signed-in user changes, however the session ended: Sign out, an expired
// session, or the account deleted on another device.

export type SessionListener = (userId: string | null, previous: string | null) => void;

let current: string | null = null;
const listeners = new Set<SessionListener>();

export function getSessionUserId(): string | null {
  return current;
}

// Listeners run only when the user actually changes
export function setSessionUser(userId: string | null): void {
  if (userId === current) return;
  const previous = current;
  current = userId;
  for (const listener of listeners) listener(userId, previous);
}

export function onSessionUserChange(listener: SessionListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

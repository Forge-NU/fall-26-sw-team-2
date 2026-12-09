import { onlineManager } from '@tanstack/react-query';
import { onSessionUserChange } from '@/lib/session';

let session = 0;
let probe: (() => Promise<boolean>) | null = null;

/** Refresh NetInfo after a failed fetch, in case its change event is late. */
export function setConnectionProbe(next: () => Promise<boolean>): () => void {
  probe = next;
  return () => { if (probe === next) probe = null; };
}
onSessionUserChange(() => { session += 1; });

export class CancelledOnlineAction extends Error {
  constructor() { super('The account changed before this action completed.'); }
}

/** Includes sign-out and back into the same account, not only A -> B. */
export function captureActionSession(): () => boolean {
  const started = session;
  return () => session === started;
}

function waitForOnline(active: () => boolean): Promise<void> {
  if (!active()) return Promise.reject(new CancelledOnlineAction());
  if (onlineManager.isOnline()) return Promise.resolve();
  return new Promise((resolve, reject) => {
    let unsubscribeOnline = () => {};
    let unsubscribeSession = () => {};
    const check = () => {
      if (active() && !onlineManager.isOnline()) return;
      unsubscribeOnline();
      unsubscribeSession();
      if (active()) resolve();
      else reject(new CancelledOnlineAction());
    };
    unsubscribeOnline = onlineManager.subscribe(check);
    unsubscribeSession = onSessionUserChange(check);
    check();
  });
}

/** Only idempotent likes/saves/follows opt in. No disk queue or upload replay. */
export async function runWhenOnline<T>(send: () => Promise<T>): Promise<T> {
  const active = captureActionSession();
  for (;;) {
    await waitForOnline(active);
    if (!active()) throw new CancelledOnlineAction();
    try {
      const result = await send();
      if (!active()) throw new CancelledOnlineAction();
      return result;
    } catch (error) {
      if (!active()) throw new CancelledOnlineAction();
      // A connection lost during the request waits and retries on reconnect.
      // HTTP errors (permissions, validation, etc.) still reach normal rollback.
      if (!(error instanceof TypeError)) throw error;
      if (onlineManager.isOnline() && probe) {
        try { onlineManager.setOnline(await probe()); }
        catch { /* A failed probe alone cannot establish an outage. */ }
      }
      if (!active()) throw new CancelledOnlineAction();
      if (onlineManager.isOnline()) throw error;
    }
  }
}

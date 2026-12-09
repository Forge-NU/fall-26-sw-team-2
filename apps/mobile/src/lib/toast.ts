import type { ToastVariant } from '@/constants/toast-tokens';

export type ToastOptions = {
  message: string;
  variant?: ToastVariant;
  /** In ms. A toast with an action defaults to ToastTokens.actionDuration. 0 stays until tapped. */
  duration?: number;
  /** One action, like Undo. Tapping it runs onPress and closes the toast. */
  action?: { label: string; onPress: () => void };
  /** top (default) or bottom, above the tab bar */
  placement?: 'top' | 'bottom';
};
type Listener = (options: ToastOptions) => void;
// Providers in mount order. A sheet can host its own provider over the root
// one; only the newest shows a toast, so it never appears twice.
const listeners: Listener[] = [];

export function showToast(options: ToastOptions): boolean {
  const newest = listeners[listeners.length - 1];
  if (!options.message.trim() || !newest) return false;
  newest(options);
  return true;
}

/** Provider lifecycle bridge; callers normally use showToast or useToast. */
export function subscribeToToasts(listener: Listener): () => void {
  listeners.push(listener);
  return () => {
    const index = listeners.lastIndexOf(listener);
    if (index !== -1) listeners.splice(index, 1);
  };
}

import { useEffect, useMemo, useState } from 'react';

import { MotionTokens } from '@/constants/motion-tokens';
import { useFirstFocus } from '@/hooks/use-first-focus';
import { useMotion } from '@/hooks/use-motion';

type Phase = 'waiting' | 'playing' | 'done';

export type ListEntrance = {
  /**
   * Changes once, when the entrance starts, so rows a tab mounted before it
   * was opened mount again and play it. Put it on each row's wrapper.
   */
  key: string;
  /** The entering animation for row `index`, or undefined outside the first open */
  entering: (index: number) => ReturnType<ReturnType<typeof useMotion>['listItem']>;
};

/**
 * The staggered entrance for a list, played once: the first time the screen
 * is opened with its data ready. Rows that mount later (scrolling, the next
 * page, a refresh, coming back to the tab) just appear. With Reduce Motion on
 * every row fades in together.
 */
export function useListEntrance(ready: boolean): ListEntrance {
  const opened = useFirstFocus();
  const motion = useMotion();
  const [phase, setPhase] = useState<Phase>('waiting');
  // Set during render, so the first render with data already has the entrance
  if (phase === 'waiting' && opened && ready) setPhase('playing');

  // The first batch of rows mounts at once; after that, new rows don't animate
  useEffect(() => {
    if (phase !== 'playing') return;
    const timer = setTimeout(() => setPhase('done'), MotionTokens.maxDuration);
    return () => clearTimeout(timer);
  }, [phase]);

  return useMemo(
    () => ({
      key: phase === 'waiting' ? 'before' : 'after',
      entering: (index: number) => (phase === 'playing' ? motion.listItem(index) : undefined),
    }),
    [phase, motion],
  );
}

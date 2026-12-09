import { useEffect, useMemo, useState } from 'react';

import { MotionTokens } from '@/constants/motion-tokens';
import { useFirstFocus } from '@/hooks/use-first-focus';
import { useMotion } from '@/hooks/use-motion';

// staggering: rows float up one after another. fading: the skeleton was up,
// so rows just fade in over it, all together, and the screen moves only once.
type Phase = 'waiting' | 'staggering' | 'fading' | 'done';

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
 * The entrance for a list, played once: the first time the screen is opened
 * with its data ready. If the data was ready before its skeleton showed, the
 * rows float up one after another. If the skeleton was on screen, they fade
 * in together instead, so a load never moves twice. Rows that mount later
 * (scrolling, the next page, a refresh, coming back to the tab) just appear.
 * With Reduce Motion on every row fades in together.
 */
export function useListEntrance(ready: boolean): ListEntrance {
  const opened = useFirstFocus();
  const motion = useMotion();
  const [phase, setPhase] = useState<Phase>('waiting');
  // Skeletons show once skeletonDelay has passed since they mounted, which
  // is when this screen mounted
  const [delayPassed, setDelayPassed] = useState(false);
  const [sawSkeleton, setSawSkeleton] = useState(false);
  // Set during render, so the first render with data already has the entrance.
  // The skeleton counts only if the screen was open while it was up, so a
  // tab that loaded before anyone opened it still gets the stagger.
  if (!sawSkeleton && delayPassed && opened && !ready) setSawSkeleton(true);
  if (phase === 'waiting' && opened && ready) setPhase(sawSkeleton ? 'fading' : 'staggering');

  useEffect(() => {
    const timer = setTimeout(() => setDelayPassed(true), MotionTokens.skeletonDelay);
    return () => clearTimeout(timer);
  }, []);

  // The first batch of rows mounts at once; after that, new rows don't animate
  useEffect(() => {
    if (phase !== 'staggering' && phase !== 'fading') return;
    const timer = setTimeout(() => setPhase('done'), MotionTokens.maxDuration);
    return () => clearTimeout(timer);
  }, [phase]);

  return useMemo(
    () => ({
      key: phase === 'waiting' ? 'before' : 'after',
      entering: (index: number) =>
        phase === 'staggering' ? motion.listItem(index) : phase === 'fading' ? motion.fadeIn() : undefined,
    }),
    [phase, motion],
  );
}

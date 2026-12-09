import { useEffect, useRef } from 'react';
import { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';

import { useMotion } from '@/hooks/use-motion';

/**
 * The x offset for a selection indicator over equal-width items: a segmented
 * control's raised piece or a tab underline. It jumps into place when first
 * measured (or when the width changes) and glides on a soft spring when the
 * selection moves.
 */
export function useGlide(index: number, itemWidth: number) {
  const { springTo } = useMotion();
  const x = useSharedValue(0);
  // Hidden until first placed, so it never flashes over the wrong item
  const shown = useSharedValue(0);
  const measuredWidth = useRef(0);

  useEffect(() => {
    if (itemWidth === 0) return;
    const to = index * itemWidth;
    if (measuredWidth.current !== itemWidth) {
      measuredWidth.current = itemWidth;
      x.value = to;
      shown.value = 1;
    } else {
      x.value = springTo(to);
    }
  }, [index, itemWidth, springTo, x, shown]);

  return useAnimatedStyle(() => ({ opacity: shown.value, transform: [{ translateX: x.value }] }));
}

import { useMemo } from 'react';
import {
  type EntryAnimationsValues,
  type ExitAnimationsValues,
  type LayoutAnimation,
  useReducedMotion,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { MotionTokens, type SpringName } from '@/constants/motion-tokens';
import { staggerDelay } from '@/lib/motion';

const { spring, duration, stagger, popScale } = MotionTokens;

/**
 * The shared way to animate. Every helper follows the iPhone's Reduce Motion
 * setting: springs become plain fades or snaps, and nothing slides or grows.
 */
export function useMotion() {
  const reduceMotion = useReducedMotion();

  return useMemo(() => {
    /** Move a value to `to`: a soft spring, or a short timing with Reduce Motion on. */
    const springTo = (to: number, name: SpringName = 'soft') => {
      'worklet';
      return reduceMotion ? withTiming(to, { duration: duration.fade }) : withSpring(to, spring[name]);
    };

    /** The save pop for a scale value: up to popScale and back. With Reduce Motion on it stays at 1. */
    const pop = () => {
      'worklet';
      return reduceMotion
        ? withTiming(1, { duration: duration.fade })
        : withSequence(withTiming(popScale, { duration: 90 }), withSpring(1, spring.soft));
    };

    /** Floats up `rise` points and fades in, after `delay` ms. A plain fade with Reduce Motion on. */
    const enterUp = (delay = 0, rise: number = stagger.rise) => {
      return (_values: EntryAnimationsValues): LayoutAnimation => {
        'worklet';
        if (reduceMotion) {
          return {
            initialValues: { opacity: 0 },
            animations: { opacity: withTiming(1, { duration: duration.fade }) },
          };
        }
        return {
          initialValues: { opacity: 0, transform: [{ translateY: rise }] },
          animations: {
            opacity: withDelay(delay, withTiming(1, { duration: duration.fade })),
            transform: [{ translateY: withDelay(delay, withSpring(0, spring.soft)) }],
          },
        };
      };
    };

    /** A fade in: content replacing a skeleton. */
    const fadeIn = () => {
      return (_values: EntryAnimationsValues): LayoutAnimation => {
        'worklet';
        return {
          initialValues: { opacity: 0 },
          animations: { opacity: withTiming(1, { duration: duration.fade }) },
        };
      };
    };

    /** A fade out. */
    const fadeOut = () => {
      return (_values: ExitAnimationsValues): LayoutAnimation => {
        'worklet';
        return {
          initialValues: { opacity: 1 },
          animations: { opacity: withTiming(0, { duration: duration.fade }) },
        };
      };
    };

    /** The entrance for row `index` of a list, or undefined past the first few rows. */
    const listItem = (index: number) => {
      const delay = staggerDelay(index);
      if (delay === null) return undefined;
      return enterUp(reduceMotion ? 0 : delay);
    };

    return { reduceMotion, springTo, pop, enterUp, fadeIn, fadeOut, listItem };
  }, [reduceMotion]);
}

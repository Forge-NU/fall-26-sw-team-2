// Pure motion math, kept out of the hooks so node --test can import it.
import { MotionTokens } from '@/constants/motion-tokens';

type Spring = { damping: number; stiffness: number; mass: number };

/**
 * About how long a spring takes to settle within 2% of its target, in ms.
 * Underdamped springs decay with e^(-ζωt), so 2% is 4 / (ζω).
 */
export function springSettleMs({ damping, stiffness, mass }: Spring): number {
  const omega = Math.sqrt(stiffness / mass);
  const zeta = damping / (2 * Math.sqrt(stiffness * mass));
  return Math.round((4 / (Math.min(zeta, 1) * omega)) * 1000);
}

/** How far past its target a spring swings, as a share of the distance (0 when it can't overshoot). */
export function springOvershoot({ damping, stiffness, mass }: Spring): number {
  const zeta = damping / (2 * Math.sqrt(stiffness * mass));
  if (zeta >= 1) return 0;
  return Math.exp((-Math.PI * zeta) / Math.sqrt(1 - zeta * zeta));
}

/**
 * The delay before row `index` starts its entrance, or null when the row
 * should simply appear: only the first few rows of a list animate.
 */
export function staggerDelay(index: number): number | null {
  const { step, maxItems } = MotionTokens.stagger;
  if (!Number.isInteger(index) || index < 0 || index >= maxItems) return null;
  return index * step;
}

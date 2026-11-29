import type { ViewProps } from 'react-native';

import { EmptyState, type EmptyStateProps } from './empty-state';

export type LoadErrorProps = ViewProps & {
  /** Finishes "Couldn't load …", e.g. "this trip" or "your saved posts". */
  what?: string;
  /** Shows "Try again" when set */
  onRetry?: () => void;
  /** badge: the alert icon on a coral circle with a primary Try again (AUTH-08) */
  variant?: 'plain' | 'badge';
  /** Replaces the icon, e.g. the cloud on the trip page's badge (TRIP-11b) */
  icon?: EmptyStateProps['icon'];
};

/**
 * The one load-failure state: "Couldn't load …" and one "Try again". Never shows
 * the raw error, which means nothing to the person using the app.
 */
export function LoadError({ what = 'this', onRetry, variant = 'plain', icon, ...props }: LoadErrorProps) {
  const badge = variant === 'badge';
  return (
    <EmptyState
      {...props}
      variant={variant}
      icon={icon ?? (badge ? 'alert-circle' : 'cloud-offline-outline')}
      title={`Couldn't load ${what}`}
      action={onRetry ? { title: 'Try again', variant: badge ? 'primary' : 'secondary', onPress: onRetry } : undefined}
    />
  );
}

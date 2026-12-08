import { router } from 'expo-router';
import type { ReactNode } from 'react';

import { ScreenHeader } from '@/components/ui/screen-header';

/** Back, and an optional centered title: other people's profiles and the follow lists */
export function BackHeader({ title, right }: { title?: string; right?: ReactNode }) {
  return (
    <ScreenHeader
      title={title}
      right={right}
      left={{
        icon: 'chevron-left',
        label: 'Back',
        onPress: () => (router.canGoBack() ? router.back() : router.navigate('/profile')),
      }}
    />
  );
}

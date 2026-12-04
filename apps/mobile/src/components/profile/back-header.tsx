import { router } from 'expo-router';

import { ScreenHeader } from '@/components/ui/screen-header';

/** Back, and an optional centered title: other people's profiles and the follow lists */
export function BackHeader({ title }: { title?: string }) {
  return (
    <ScreenHeader
      title={title}
      left={{
        icon: 'chevron-left',
        label: 'Back',
        onPress: () => (router.canGoBack() ? router.back() : router.navigate('/profile')),
      }}
    />
  );
}

import { useLocalSearchParams } from 'expo-router';

import { FollowListView } from '@/components/profile/follow-list-view';

export default function FollowersScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <FollowListView userId={id} list="followers" />;
}

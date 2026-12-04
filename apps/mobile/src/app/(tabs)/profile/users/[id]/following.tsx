import { useLocalSearchParams } from 'expo-router';

import { FollowListView } from '@/components/profile/follow-list-view';

export default function FollowingScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <FollowListView userId={id} list="following" />;
}

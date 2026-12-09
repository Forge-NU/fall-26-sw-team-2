import { Button } from '@/components/ui/button';
import { Pop } from '@/components/ui/pop';
import { useFollow } from '@/hooks/use-follow';

type FollowButtonProps = {
  userId: string;
  /** "@username", or the name before onboarding */
  handle: string;
  isFollowing: boolean;
  size?: 'large' | 'small';
};

/** Primary (coral) "Follow", secondary (gray) "Following". Callers leave it out on your own profile. */
export function FollowButton({ userId, handle, isFollowing, size = 'large' }: FollowButtonProps) {
  const { toggle } = useFollow(userId);
  // Pops once on Follow. The button's own press already gave the haptic
  return (
    <Pop on={isFollowing} haptic={false}>
    <Button
      title={isFollowing ? 'Following' : 'Follow'}
      variant={isFollowing ? 'secondary' : 'primary'}
      size={size}
      accessibilityLabel={isFollowing ? `Unfollow ${handle}` : `Follow ${handle}`}
      accessibilityState={{ selected: isFollowing }}
      onPress={() => toggle(isFollowing)}
    />
    </Pop>
  );
}

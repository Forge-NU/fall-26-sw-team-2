import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import type { UserResponse } from 'shared-types';

import { AppText } from '@/components/ui/app-text';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { AvatarTokens } from '@/constants/avatar-tokens';
import { Spacing } from '@/constants/theme';
import { openTravelerMap } from '@/lib/map/traveler-map';
import { FollowButton } from './follow-button';

type ProfileHeaderProps = {
  profile: UserResponse;
  /** Null on your own profile, which never shows the follow button */
  isFollowing: boolean | null;
  /** Shows Edit profile instead of the follow button */
  isOwn?: boolean;
};

/**
 * Avatar, name, @username and the follower/following counts, which open the
 * lists (PROF-01a, 03a). Then Edit profile on your own, or Follow on someone else's.
 */
export function ProfileHeader({ profile, isFollowing, isOwn = false }: ProfileHeaderProps) {
  const name = `${profile.firstName} ${profile.lastName}`.trim();
  // Usernames are null until onboarding finishes
  const handle = profile.username ? `@${profile.username}` : '';
  // No name: the @handle is the title, with nothing under it
  const title = name || handle;
  const openList = (list: 'followers' | 'following') =>
    router.push({ pathname: `/profile/users/[id]/${list}`, params: { id: profile.id } });

  return (
    <View style={styles.header}>
      <View style={styles.identity}>
        <Avatar name={title} uri={profile.avatarUrl} size="large" />
        <View style={styles.copy}>
          <AppText variant="title" numberOfLines={1} accessibilityRole="header">
            {title}
          </AppText>
          {name && handle ? (
            <AppText variant="footnote" color="textSecondary" numberOfLines={1}>
              {handle}
            </AppText>
          ) : null}
          <View style={styles.counts}>
            <Count value={profile.followerCount} label="followers" onPress={() => openList('followers')} />
            <AppText variant="footnote" color="textSecondary">
              ·
            </AppText>
            <Count value={profile.followingCount} label="following" onPress={() => openList('following')} />
          </View>
        </View>
      </View>
      <View style={styles.actions}>
        {isOwn ? (
          <View style={styles.action}>
            <Button title="Edit profile" variant="secondary" onPress={() => router.push('/profile/edit')} />
          </View>
        ) : isFollowing !== null ? (
          <View style={styles.action}>
            <FollowButton userId={profile.id} handle={title} isFollowing={isFollowing} />
          </View>
        ) : null}
        {/* Every place they've posted from (MAP-4 #95): the only way into their map */}
        <View style={styles.action}>
          <Button
            title="Map"
            variant="secondary"
            accessibilityLabel={isOwn ? 'See your places on the map' : `See ${title}'s places on the map`}
            onPress={() => openTravelerMap(profile.id)}
          />
        </View>
      </View>
    </View>
  );
}

function Count({ value, label, onPress }: { value: number; label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${value} ${label}`} hitSlop={Spacing.two} onPress={onPress}>
      <AppText variant="label">
        {value}{' '}
        <AppText variant="footnote" color="textSecondary">
          {label}
        </AppText>
      </AppText>
    </Pressable>
  );
}

/** The header while the profile loads (PROF-08b): the avatar and three lines, no button */
export function ProfileHeaderSkeleton() {
  const avatar = AvatarTokens.sizes.large.diameter;
  return (
    <View style={styles.identity} accessibilityLabel="Loading" accessibilityState={{ busy: true }}>
      <Skeleton circle width={avatar} height={avatar} />
      <View style={styles.copy}>
        <Skeleton width="70%" height={Spacing.four} />
        <Skeleton width="45%" />
        <Skeleton width="60%" />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { gap: Spacing.three },
  actions: { flexDirection: 'row', gap: Spacing.two },
  action: { flex: 1 },
  identity: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  copy: { flex: 1, minWidth: 0, gap: Spacing.half },
  counts: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one, marginTop: Spacing.one },
});

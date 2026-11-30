import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import type { UserResponse } from 'shared-types';

import { AppText } from '@/components/ui/app-text';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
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

/** Avatar, @username and the follower/following counts, which open the lists. */
export function ProfileHeader({ profile, isFollowing, isOwn = false }: ProfileHeaderProps) {
  const name = `${profile.firstName} ${profile.lastName}`.trim();
  // Usernames are null until onboarding finishes, so fall back to the name
  const handle = profile.username ? `@${profile.username}` : name;
  const openList = (list: 'followers' | 'following') =>
    router.push({ pathname: `/profile/users/[id]/${list}`, params: { id: profile.id, username: profile.username ?? undefined } });

  return (
    <View style={styles.header}>
      <View style={styles.identity}>
        <Avatar name={name || handle} uri={profile.avatarUrl} size="large" />
        <View style={styles.copy}>
          <AppText variant="heading" numberOfLines={1} adjustsFontSizeToFit accessibilityRole="header">
            {handle}
          </AppText>
          {name ? (
            <AppText variant="label" color="placeholderGray" numberOfLines={1}>
              {name}
            </AppText>
          ) : null}
          <View style={styles.counts}>
            <Count value={profile.followerCount} label="followers" onPress={() => openList('followers')} />
            <AppText variant="caption" color="placeholderGray">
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
        ) : null}
        {!isOwn && isFollowing !== null && (
          <View style={styles.action}>
            <FollowButton userId={profile.id} handle={handle} isFollowing={isFollowing} />
          </View>
        )}
        {/* Every place they've posted from (MAP-4 #95). REB-11 #168 moves it into the redesigned header. */}
        <View style={styles.action}>
          <Button
            title="Map"
            variant="secondary"
            accessibilityLabel={isOwn ? 'See your places on the map' : `See ${name || handle}'s places on the map`}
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
        {value} <AppText variant="label" color="placeholderGray">{label}</AppText>
      </AppText>
    </Pressable>
  );
}

export function ProfileHeaderSkeleton() {
  return (
    <View style={styles.identity}>
      <Skeleton circle width={80} height={80} />
      <View style={styles.copy}>
        <Skeleton width="70%" height={32} />
        <Skeleton width="50%" />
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
  counts: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, marginTop: Spacing.one },
});

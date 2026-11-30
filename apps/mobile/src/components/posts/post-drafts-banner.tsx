import { router } from 'expo-router';
import { Pressable, StyleSheet } from 'react-native';

import { Icon } from '@/components/icon';
import { AppText } from '@/components/ui/app-text';
import { Theme } from '@/constants/theme';
import { TripPageTokens } from '@/constants/trip-page-tokens';
import { usePostDrafts } from '@/hooks/use-post-drafts';

const T = TripPageTokens.draftsBanner;

// Shown on the owner's trip page when a post on this phone didn't finish
// uploading (TRIP-07). Tapping opens the newest stuck draft to retry it.
export function PostDraftsBanner({ tripId }: { tripId: string }) {
  const { stuck } = usePostDrafts(tripId);
  if (stuck.length === 0) return null;

  const latest = stuck[0];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint="Opens the draft so you can retry the upload"
      onPress={() => router.push({ pathname: '/posts/new', params: { tripId, draftId: latest.id } })}
      style={({ pressed }) => [styles.banner, pressed && styles.pressed]}>
      <Icon name="cloud-offline" size={T.iconSize} color="red800" />
      <AppText variant="subhead" color="errorText" style={styles.message}>
        {stuck.length === 1 ? "1 post didn't finish uploading" : `${stuck.length} posts didn't finish uploading`}
      </AppText>
      <AppText variant="label" color="errorText">
        Try again
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  banner: {
    minHeight: T.minHeight,
    flexDirection: 'row',
    alignItems: 'center',
    gap: T.gap,
    paddingHorizontal: T.padding,
    borderRadius: T.borderRadius,
    backgroundColor: Theme.colors.errorBg,
  },
  message: { flex: 1 },
  pressed: { opacity: 0.7 },
});

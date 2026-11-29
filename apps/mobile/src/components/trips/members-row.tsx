import { Pressable, StyleSheet, View } from 'react-native';
import type { TripMemberResponse } from 'shared-types';

import { Icon } from '@/components/icon';
import { AppText } from '@/components/ui/app-text';
import { Avatar } from '@/components/ui/avatar';
import { ButtonTokens } from '@/constants/button-tokens';
import { Radii, Spacing, Theme } from '@/constants/theme';
import { displayName } from '@/lib/display-name';
import { memberAvatars, peopleLabel } from '@/lib/invites';

type MembersRowProps = {
  members: TripMemberResponse[];
  onPress: () => void;
};

/**
 * Who's on a shared trip (#138 COLLAB-4): overlapping avatars, the owner
 * first, and how many people. Only members see it. Tapping opens the members
 * sheet.
 */
export function MembersRow({ members, onPress }: MembersRowProps) {
  const { shown, more } = memberAvatars(members);
  const label = peopleLabel(members.length);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label} on this trip. Show members`}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <View style={styles.avatars} importantForAccessibility="no-hide-descendants">
        {shown.map((member, i) => (
          <View key={member.id} style={[styles.avatar, i > 0 && styles.overlap]}>
            <Avatar name={displayName(member)} uri={member.avatarUrl} size="small" />
          </View>
        ))}
        {/* The people past the avatars shown; the label has the total */}
        {more > 0 ? (
          <AppText variant="caption" color="textSecondary" style={styles.more}>
            +{more}
          </AppText>
        ) : null}
      </View>
      <AppText variant="label" style={styles.label}>
        {label}
      </AppText>
      <Icon name="chevron-right" size={Spacing.three} color="neutral500" />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: ButtonTokens.minHeight,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    borderRadius: Radii.md,
  },
  pressed: { opacity: 0.6 },
  avatars: { flexDirection: 'row', alignItems: 'center' },
  more: { marginLeft: Spacing.one },
  // A ring in the page color separates the overlapping avatars
  avatar: { borderRadius: Radii.full, borderWidth: 2, borderColor: Theme.colors.background },
  overlap: { marginLeft: -Spacing.two },
  label: { flex: 1 },
});

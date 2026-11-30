import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import type { TripMemberResponse, TripResponse, UserSummary } from 'shared-types';

import { Icon } from '@/components/icon';
import { AppText } from '@/components/ui/app-text';
import { Avatar } from '@/components/ui/avatar';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Radii, Spacing, Theme } from '@/constants/theme';
import { TripPageTokens } from '@/constants/trip-page-tokens';
import { displayName } from '@/lib/display-name';
import { memberAvatars } from '@/lib/invites';
import { peopleNames, tripWhereWhen, type TripTab } from '@/lib/trip-page';

const T = TripPageTokens;

const TABS = [
  { key: 'posts', label: 'Posts' },
  // The lock: only people on the trip see the Bucket
  { key: 'bucket', label: 'Bucket', leadingIcon: 'lock' },
] as const;

type TripHeaderProps = {
  trip: TripResponse;
  meId: string;
  today: string;
  /** Owner or collaborator: the byline is the people line, which opens Members */
  onTrip: boolean;
  /** Everyone on the trip, the owner first, once loaded. Only loaded for people on it. */
  members: TripMemberResponse[] | undefined;
  onOpenMembers: () => void;
  /** Posts | Bucket. Left out for people who aren't on the trip. */
  tab?: TripTab;
  onTabChange?: (tab: TripTab) => void;
};

/**
 * The top of the trip page, above the day chips: the title, the byline and,
 * for people on the trip, the Posts | Bucket switch. It scrolls with the page.
 */
export function TripHeader({ trip, meId, today, onTrip, members, onOpenMembers, tab, onTabChange }: TripHeaderProps) {
  const whereWhen = tripWhereWhen(trip, today);
  return (
    <View style={styles.header}>
      <View style={styles.titleBlock}>
        <AppText variant="display" accessibilityRole="header">
          {trip.title}
        </AppText>
        {/* People on the trip see who's on it, and open Members (and Invite) from
            it, even while the list is loading or failed: just the owner until
            then. Anyone else sees whose trip it is (the list is members only). */}
        {onTrip ? (
          <PeopleLine
            members={members && members.length > 0 ? members : [trip.owner]}
            meId={meId}
            whereWhen={whereWhen}
            onPress={onOpenMembers}
          />
        ) : (
          <AuthorLine trip={trip} meId={meId} whereWhen={whereWhen} />
        )}
      </View>
      {tab && onTabChange ? (
        <SegmentedControl segments={TABS} value={tab} onChange={onTabChange} accessibilityLabel="Trip sections" />
      ) : null}
    </View>
  );
}

type PeopleLineProps = {
  members: UserSummary[];
  meId: string;
  whereWhen: string;
  onPress: () => void;
};

// Kind=Shared: faces, "You, Maya and Leo", where and when, and a chevron
function PeopleLine({ members, meId, whereWhen, onPress }: PeopleLineProps) {
  const { shown } = memberAvatars(members, T.byline.maxFaces);
  const names = peopleNames(members, meId);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${names}. ${whereWhen}`}
      accessibilityHint="Shows who's on this trip"
      onPress={onPress}
      style={({ pressed }) => [styles.byline, pressed && styles.pressed]}>
      <View style={styles.faces} importantForAccessibility="no-hide-descendants">
        {shown.map((member, i) => (
          <View key={member.id} style={[styles.face, i > 0 && styles.overlap]}>
            <Avatar name={displayName(member)} uri={member.avatarUrl} size="chip" />
          </View>
        ))}
      </View>
      <View style={styles.people}>
        <AppText variant="subhead" numberOfLines={1}>
          {names}
        </AppText>
        <AppText variant="subhead" color="textSecondary" numberOfLines={1}>
          {whereWhen}
        </AppText>
      </View>
      <Icon name="chevron-right" size={T.byline.chevronSize} color="neutral500" />
    </Pressable>
  );
}

type AuthorLineProps = {
  trip: TripResponse;
  meId: string;
  whereWhen: string;
};

// Kind=Solo (or Live): the owner, then where and when. Opens their profile.
function AuthorLine({ trip, meId, whereWhen }: AuthorLineProps) {
  const name = displayName(trip.owner);
  const openOwner = () => {
    if (trip.owner.id === meId) router.navigate('/profile');
    else router.push({ pathname: '/users/[id]', params: { id: trip.owner.id } });
  };
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`${name}. ${whereWhen}`}
      accessibilityHint="Opens their profile"
      onPress={openOwner}
      style={({ pressed }) => [styles.byline, pressed && styles.pressed]}>
      <Avatar name={name} uri={trip.owner.avatarUrl} size="chip" />
      <AppText variant="subhead" numberOfLines={1} style={styles.people}>
        {name}
        <AppText variant="subhead" color="textSecondary">
          {` · ${whereWhen}`}
        </AppText>
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  header: {
    paddingHorizontal: Spacing.three,
    paddingBottom: T.header.paddingBottom,
    gap: T.header.gap,
  },
  titleBlock: { gap: T.header.titleGap },
  byline: { flexDirection: 'row', alignItems: 'center', gap: T.byline.gap },
  pressed: { opacity: 0.6 },
  faces: { flexDirection: 'row', alignItems: 'center' },
  // A ring in the page color separates the overlapping faces
  face: { borderRadius: Radii.full, borderWidth: T.byline.faceRing, borderColor: Theme.colors.background },
  overlap: { marginLeft: T.byline.faceOverlap },
  people: { flex: 1 },
});

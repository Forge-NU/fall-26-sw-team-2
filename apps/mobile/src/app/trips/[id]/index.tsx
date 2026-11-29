import { useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { PostResponse, StoryResponse, TripResponse } from 'shared-types';

import { queryKeys } from '@/api/query-keys';
import { MembersSheet } from '@/components/trips/members-sheet';
import { leaveTrip, tripScreenError } from '@/components/trips/trip-error-state';
import { TripBucket } from '@/components/trips/trip-bucket';
import { TripFooter } from '@/components/trips/trip-footer';
import { TripHeader } from '@/components/trips/trip-header';
import { TripPosts } from '@/components/trips/trip-posts';
import { IconButton } from '@/components/ui/icon-button';
import { Screen } from '@/components/ui/screen';
import { ScreenHeader } from '@/components/ui/screen-header';
import { Skeleton } from '@/components/ui/skeleton';
import { ChipTokens } from '@/constants/chip-tokens';
import { Spacing, Typography } from '@/constants/theme';
import { TripPageTokens } from '@/constants/trip-page-tokens';
import { useTripStories } from '@/hooks/use-stories';
import { useTripMembers } from '@/hooks/use-trip-members';
import { useTrip, useTripPosts } from '@/hooks/use-trips';
import { useCurrentUser } from '@/lib/current-user';
import { displayName } from '@/lib/display-name';
import { toggleSave } from '@/lib/engagement';
import { shareTrip } from '@/lib/share-trip';
import {
  dayAnchor,
  defaultTab,
  fallbackDay,
  initialDay,
  postScrollTarget,
  type TripTab,
} from '@/lib/trip-page';
import { isActiveTrip } from '@/lib/trips';
import { todayLocalIso, tripDays } from '@/utils/local-date';

type Params = {
  id: string;
  /** YYYY-MM-DD: opens on that day, e.g. from a story */
  day?: string;
  /** A post id: opens on that post, under its day and place (FEED-2, post detail) */
  post?: string;
};

export default function TripScreen() {
  const { id, day, post } = useLocalSearchParams<Params>();
  const trip = useTrip(id);
  const posts = useTripPosts(id);
  // Not part of loading or errors: the page works without its stories
  const stories = useTripStories(id);
  const user = useCurrentUser();

  const data = trip.data;
  const queryClient = useQueryClient();
  const refetch = () => {
    void trip.refetch();
    void posts.refetch();
    void stories.refetch();
    // The people line's list, and the owner's pending invites, if loaded
    void queryClient.invalidateQueries({ queryKey: queryKeys.tripMembers(id), exact: true });
    void queryClient.invalidateQueries({ queryKey: queryKeys.tripInvites(id), exact: true });
  };

  return (
    <Screen
      gutters={false}
      edges={['top']}
      flushBottom
      loading={trip.isPending || posts.isPending}
      loadingFallback={<TripSkeleton />}
      {...tripScreenError(data && posts.data ? null : (trip.error ?? posts.error))}
      onRetry={refetch}
      header={
        <ScreenHeader
          left={{ icon: 'chevron-left', label: 'Back', onPress: leaveTrip }}
          right={data ? <TripActions trip={data} meId={user.id} /> : null}
        />
      }>
      {data && posts.data ? (
        <TripBody
          trip={data}
          posts={posts.data}
          stories={stories.data ?? []}
          meId={user.id}
          dayParam={day}
          postParam={post}
          refreshing={trip.isRefetching || posts.isRefetching}
          onRefresh={refetch}
        />
      ) : null}
    </Screen>
  );
}

// The nav bar's buttons. The owner: Share (once published) and Edit. People
// who aren't on the trip: Save and Share. A collaborator: none (SHARE-07a).
// Invite people lives in Members, from the people line.
function TripActions({ trip, meId }: { trip: TripResponse; meId: string }) {
  const isOwner = trip.owner.id === meId;
  const onTrip = isOwner || trip.myRole != null;
  // A link to a draft opens "not found" for anyone else, so only published trips share
  const share =
    trip.status === 'published' ? (
      <IconButton icon="share" accessibilityLabel="Share trip" onPress={() => shareTrip(trip)} />
    ) : null;

  if (!onTrip) {
    return (
      <>
        <IconButton
          icon="bookmark"
          selectedIcon="bookmark-filled"
          selected={trip.savedByMe}
          accessibilityLabel={trip.savedByMe ? 'Unsave trip' : 'Save trip'}
          onPress={() => toggleSave('trip', trip)}
        />
        {share}
      </>
    );
  }
  if (!isOwner) return null;
  return (
    <>
      {share}
      <IconButton
        icon="pencil"
        accessibilityLabel="Edit trip"
        onPress={() => router.push({ pathname: '/trips/[id]/edit', params: { id: trip.id } })}
      />
    </>
  );
}

type TripBodyProps = {
  trip: TripResponse;
  posts: PostResponse[];
  /** Kept stories ("Add to trip"), including ones that left the stories bar */
  stories: StoryResponse[];
  meId: string;
  dayParam?: string | string[];
  postParam?: string | string[];
  refreshing: boolean;
  onRefresh: () => void;
};

function TripBody({ trip, posts, stories, meId, dayParam, postParam, refreshing, onRefresh }: TripBodyProps) {
  const isOwner = trip.owner.id === meId;
  // Owner or collaborator (#133 COLLAB-2). Only they get the people line and the Bucket.
  const onTrip = isOwner || trip.myRole != null;
  const members = useTripMembers(trip.id, onTrip);
  const [membersOpen, setMembersOpen] = useState(false);
  const insets = useSafeAreaInsets();
  const today = todayLocalIso();
  const days = tripDays(trip.startDate, trip.endDate);

  // Where the page opens: the linked post, the linked day, or today on an
  // active trip. A link to a post that isn't here opens at the top. Worked out
  // once, from the data the page opened with.
  const [target] = useState(() => {
    if (postParam !== undefined) return postScrollTarget(posts, postParam, days);
    const linkedDay = initialDay(dayParam, days) ?? (isActiveTrip(trip, today) ? today : null);
    // The first day is already at the top
    return linkedDay && linkedDay !== days[0] ? { day: linkedDay, anchor: dayAnchor(linkedDay) } : null;
  });
  const [tab, setTab] = useState<TripTab>(() =>
    defaultTab({ myRole: trip.myRole, postCount: posts.length, hasPostParam: typeof postParam === 'string' }),
  );
  // The Bucket mounts the first time it's opened, then both sides stay mounted
  // so switching back keeps each one's scroll position and day chips
  const [bucketOpened, setBucketOpened] = useState(tab === 'bucket');
  const changeTab = (next: TripTab) => {
    setTab(next);
    if (next === 'bucket') setBucketOpened(true);
  };
  const initialChipDay = target?.day ?? days[0];
  // The day Add post starts on: the one being read on the Posts side
  const addPostDay = useRef(posts.length > 0 ? initialChipDay : fallbackDay(trip, posts, stories, today));
  const [footerHeight, setFooterHeight] = useState(0);

  const canPublish = isOwner && trip.status === 'draft' && posts.length > 0;
  const showFooter = isOwner && (tab === 'posts' || canPublish);
  const bottomInset = showFooter ? footerHeight : insets.bottom + Spacing.three;

  const addPost = () =>
    router.push({ pathname: '/posts/new', params: { tripId: trip.id, visitedOn: addPostDay.current } });

  const header = (
    <TripHeader
      trip={trip}
      meId={meId}
      today={today}
      onTrip={onTrip}
      members={onTrip ? members.data?.items : undefined}
      onOpenMembers={() => setMembersOpen(true)}
      tab={onTrip ? tab : undefined}
      onTabChange={onTrip ? changeTab : undefined}
    />
  );

  return (
    <View style={styles.flex}>
      <TabLayer active={tab === 'posts' || !onTrip}>
        <TripPosts
          header={header}
          tripId={trip.id}
          startDate={trip.startDate}
          days={days}
          posts={posts}
          stories={stories}
          isOwner={isOwner}
          isCollaborator={!isOwner && onTrip}
          ownerName={displayName(trip.owner)}
          target={target}
          initialDay={initialChipDay}
          onDayChange={(day) => {
            addPostDay.current = day;
          }}
          onAddPost={addPost}
          bottomInset={bottomInset}
          refreshing={refreshing}
          onRefresh={onRefresh}
        />
      </TabLayer>
      {onTrip && bucketOpened ? (
        <TabLayer active={tab === 'bucket'}>
          <TripBucket header={header} bottomInset={bottomInset} refreshing={refreshing} onRefresh={onRefresh} />
        </TabLayer>
      ) : null}

      {isOwner ? (
        <TripFooter
          tab={tab}
          canPublish={canPublish}
          onAddPost={addPost}
          onPublish={() => router.push({ pathname: '/trips/[id]/publish', params: { id: trip.id } })}
          onLayout={(event) => setFooterHeight(event.nativeEvent.layout.height)}
        />
      ) : null}

      {onTrip ? (
        <MembersSheet visible={membersOpen} onClose={() => setMembersOpen(false)} trip={trip} isOwner={isOwner} />
      ) : null}
    </View>
  );
}

// One side of Posts | Bucket. The other side stays mounted underneath, hidden
// from touch and screen readers (not `display: none`, which can lose its
// scroll position).
function TabLayer({ active, children }: { active: boolean; children: ReactNode }) {
  return (
    <View
      style={[StyleSheet.absoluteFill, !active && styles.hidden]}
      pointerEvents={active ? 'auto' : 'none'}
      accessibilityElementsHidden={!active}
      importantForAccessibility={active ? 'auto' : 'no-hide-descendants'}>
      {children}
    </View>
  );
}

// Shaped like the page: title, byline, day chips and a post's photo
function TripSkeleton() {
  return (
    <View style={styles.skeleton}>
      <Skeleton height={Typography.display.lineHeight} width="70%" />
      <Skeleton height={Typography.subhead.lineHeight * 2} width="60%" />
      <View style={styles.skeletonChips}>
        <Skeleton height={ChipTokens.height} width="18%" />
        <Skeleton height={ChipTokens.height} width="18%" />
        <Skeleton height={ChipTokens.height} width="18%" />
      </View>
      <Skeleton height={Typography.title.lineHeight} width="50%" />
      <Skeleton height={TripPageTokens.post.mediaHeight} />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  hidden: { opacity: 0 },
  skeleton: { paddingHorizontal: Spacing.three, gap: Spacing.three },
  skeletonChips: { flexDirection: 'row', gap: TripPageTokens.chipBar.gap },
});

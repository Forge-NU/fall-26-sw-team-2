import { useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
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
import { defaultTab, fallbackDay, pageTarget, type TripTab } from '@/lib/trip-page';
import { todayLocalIso, tripDays } from '@/utils/local-date';
import { usePullRefresh } from '@/hooks/use-pull-refresh';

type Params = {
  id: string;
  /** YYYY-MM-DD: opens on that day, e.g. from a story */
  day?: string;
  /** A post id: opens on that post, under its day and place (FEED-2, post detail) */
  post?: string;
  /** 'bucket': opens on the Bucket, for people on the trip (a Planning row in Saved) */
  tab?: string;
};

export default function TripScreen() {
  const { id, day, post, tab } = useLocalSearchParams<Params>();
  // A copy from the card that was tapped shows the header at once (DATA-1)
  const trip = useTrip(id, { fromCache: true });
  const posts = useTripPosts(id);
  // Not part of loading or errors: the page works without its stories
  const stories = useTripStories(id);
  const user = useCurrentUser();

  const data = trip.data;
  const queryClient = useQueryClient();
  const refetch = () =>
    Promise.all([
      trip.refetch(),
      posts.refetch(),
      stories.refetch(),
      // The people line's list, and the owner's pending invites, if loaded
      queryClient.invalidateQueries({ queryKey: queryKeys.tripMembers(id), exact: true }),
      queryClient.invalidateQueries({ queryKey: queryKeys.tripInvites(id), exact: true }),
    ]);
  // The spinner follows the user's pull, not a background refresh (DATA-1)
  const pull = usePullRefresh(refetch);

  return (
    <Screen
      gutters={false}
      edges={['top']}
      flushBottom
      loading={!data && (trip.isPending || posts.isPending)}
      loadingFallback={<TripSkeleton />}
      {...tripScreenError(data && posts.data ? null : (trip.error ?? posts.error))}
      onRetry={() => void refetch()}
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
          tabParam={tab}
          refreshing={pull.refreshing}
          onRefresh={pull.onRefresh}
        />
      ) : data && !posts.error ? (
        <TripPreview trip={data} meId={user.id} linked={typeof post === 'string' || typeof day === 'string'} tabParam={tab} />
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
  tabParam?: string | string[];
  refreshing: boolean;
  onRefresh: () => void;
};

function TripBody({ trip, posts, stories, meId, dayParam, postParam, tabParam, refreshing, onRefresh }: TripBodyProps) {
  const isOwner = trip.owner.id === meId;
  // Owner or collaborator (#133 COLLAB-2). Only they get the people line and the Bucket.
  const onTrip = isOwner || trip.myRole != null;
  const members = useTripMembers(trip.id, onTrip);
  const [membersOpen, setMembersOpen] = useState(false);
  const insets = useSafeAreaInsets();
  const today = todayLocalIso();
  const days = tripDays(trip.startDate, trip.endDate);

  // Where the page opens (see pageTarget). Worked out once, from the data the
  // page opened with.
  const [target] = useState(() => pageTarget({ posts, postParam, dayParam, days, trip, today }));
  const [tab, setTab] = useState<TripTab>(() =>
    defaultTab({
      onTrip,
      postCount: posts.length,
      linked: typeof postParam === 'string' || typeof dayParam === 'string',
      tabParam,
    }),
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
          <TripBucket
            header={header}
            tripId={trip.id}
            meId={meId}
            isOwner={isOwner}
            bottomInset={bottomInset}
            onRefresh={onRefresh}
          />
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

// The trip is known (from the card that was tapped, or a prefetch) but its
// posts aren't yet: the real header, then skeletons where the posts go.
// TripBody replaces it once they load, with the header in the same place.
function TripPreview({
  trip,
  meId,
  linked,
  tabParam,
}: {
  trip: TripResponse;
  meId: string;
  linked: boolean;
  tabParam?: string | string[];
}) {
  const onTrip = trip.owner.id === meId || trip.myRole != null;
  const members = useTripMembers(trip.id, onTrip);
  // The tab TripBody will open on, from the trip's own post count
  const tab = defaultTab({ onTrip, postCount: trip.postCount, linked, tabParam });
  return (
    <ScrollView style={styles.flex} scrollEnabled={false}>
      <TripHeader
        trip={trip}
        meId={meId}
        today={todayLocalIso()}
        onTrip={onTrip}
        members={onTrip ? members.data?.items : undefined}
        onOpenMembers={() => {}}
        tab={onTrip ? tab : undefined}
        onTabChange={onTrip ? () => {} : undefined}
      />
      <View style={styles.skeleton}>
        <View style={styles.skeletonChips}>
          <Skeleton height={ChipTokens.height} width="18%" />
          <Skeleton height={ChipTokens.height} width="18%" />
          <Skeleton height={ChipTokens.height} width="18%" />
        </View>
        <Skeleton height={Typography.title.lineHeight} width="50%" />
        <Skeleton height={TripPageTokens.post.mediaHeight} />
      </View>
    </ScrollView>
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

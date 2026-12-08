import { router } from 'expo-router';
import { FlatList, StyleSheet, View } from 'react-native';
import type { StoryGroup } from 'shared-types';

import { StoryBubble, StoryBubbleSkeleton } from '@/components/feed/story-bubble';
import { Spacing } from '@/constants/theme';
import { useStoriesFeed } from '@/hooks/use-stories';
import { useStoryUploads } from '@/hooks/use-story-uploads';
import { useCurrentUser } from '@/lib/current-user';
import { displayName } from '@/lib/display-name';
import { isGroupSeen, useSeenStories } from '@/lib/story-seen';
import { showFailedStoryActions } from '@/lib/story-upload-actions';
import { storyOwnerName } from '@/lib/stories';

/**
 * The stories bar at the top of the feed (#25 STORY-3, redesigned in #27
 * FEED-2, frames FEED-04a to e): your bubble first, then the people you
 * follow with active stories. Your bubble shows a story you're posting
 * (spinning ring) or one that failed (red ring; tap for Try again or Discard).
 * Someone's ring turns grey once you've opened all their stories on this phone.
 */
export function StoriesRow() {
  const user = useCurrentUser();
  const { groups, isPending, loadMore } = useStoriesFeed();
  const seen = useSeenStories();
  const others = groups.filter((group) => group.owner.id !== user.id);
  const ownGroup = groups.find((group) => group.owner.id === user.id);

  return (
    <FlatList
      horizontal
      data={others}
      keyExtractor={(group) => group.owner.id}
      renderItem={({ item }) => <PersonBubble group={item} seen={isGroupSeen(item, seen)} />}
      ListHeaderComponent={
        <View style={styles.row}>
          <OwnBubble ownGroup={ownGroup} avatarUrl={user.avatarUrl} name={displayName(user)} />
          {isPending ? [0, 1, 2].map((key) => <StoryBubbleSkeleton key={key} />) : null}
        </View>
      }
      ItemSeparatorComponent={Separator}
      onEndReached={loadMore}
      onEndReachedThreshold={0.5}
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.content}
    />
  );
}

function openStories(ownerId: string) {
  router.push({ pathname: '/stories/[ownerId]', params: { ownerId } });
}

function newStory() {
  router.navigate('/story/new');
}

// Your bubble: failed stories win over ones posting, which win over your own
// stories. Failed ones are handled one at a time from the sheet (the badge
// counts them); the next shows once one is retried or discarded. Otherwise
// tapping opens your stories, or the composer if you have none, and the +
// starts a new one, also while one is posting.
function OwnBubble({
  ownGroup,
  avatarUrl,
  name,
}: {
  ownGroup: StoryGroup | undefined;
  avatarUrl: string | null;
  name: string;
}) {
  const uploads = useStoryUploads();
  const failed = uploads.filter((upload) => upload.status === 'failed');
  const posting = uploads.filter((upload) => upload.status !== 'failed');
  const openOwn = () => (ownGroup ? openStories(ownGroup.owner.id) : newStory());

  if (failed.length > 0) {
    const [first] = failed;
    return (
      <StoryBubble
        state="failed"
        label="Try again"
        photoUri={first.draft.photo.uri}
        failedCount={failed.length}
        accessibilityLabel={
          failed.length > 1
            ? `${failed.length} stories didn't post. Try again or discard them one at a time.`
            : "Your story didn't post. Try again or discard it."
        }
        onPress={() => showFailedStoryActions(first.id)}
      />
    );
  }
  if (posting.length > 0) {
    return (
      <StoryBubble
        state="posting"
        label="Posting…"
        photoUri={posting[0].draft.photo.uri}
        accessibilityLabel={posting.length > 1 ? `Posting ${posting.length} stories` : 'Posting your story'}
        onPress={ownGroup ? openOwn : undefined}
        onAddPress={newStory}
      />
    );
  }
  const count = ownGroup?.stories.length ?? 0;
  return (
    <StoryBubble
      state="own"
      label="Your story"
      photoUri={avatarUrl}
      name={name}
      accessibilityLabel={
        count > 0 ? `Your story, ${count} ${count === 1 ? 'photo' : 'photos'}` : 'Your story. Add a story.'
      }
      onPress={openOwn}
      onAddPress={newStory}
    />
  );
}

function PersonBubble({ group, seen }: { group: StoryGroup; seen: boolean }) {
  const name = storyOwnerName(group.owner);
  const count = group.stories.length;
  return (
    <StoryBubble
      state={seen ? 'seen' : 'unseen'}
      label={group.owner.firstName || name}
      photoUri={group.owner.avatarUrl}
      name={displayName(group.owner)}
      accessibilityLabel={`${name}'s story, ${count} ${count === 1 ? 'photo' : 'photos'}${seen ? ', seen' : ''}`}
      onPress={() => openStories(group.owner.id)}
    />
  );
}

function Separator() {
  return <View style={styles.separator} />;
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.one,
  },
  row: {
    flexDirection: 'row',
    gap: Spacing.two,
    marginRight: Spacing.two,
  },
  separator: {
    width: Spacing.two,
  },
});

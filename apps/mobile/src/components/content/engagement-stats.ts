import type { PostResponse, TripResponse } from "shared-types";
import { toggleLike, toggleSave } from "@/lib/engagement";
import type { Stat } from "./stat-row";

/**
 * Like, comment and save buttons with their counts, for PostCard and post
 * detail. Without `onCommentsPress` the comment count isn't shown. With
 * `onLikesPress` the like count opens who liked it and the heart still likes.
 * None when the viewer can't use them (`canInteract`): a collaborator on a
 * trip that isn't published yet, where the API turns them all down.
 */
export function postStats(
  post: PostResponse,
  { onCommentsPress, onLikesPress }: { onCommentsPress?: () => void; onLikesPress?: () => void } = {},
): Stat[] {
  if (!post.canInteract) return [];
  return [
    {
      key: "likes",
      label: "likes",
      icon: "heart",
      count: post.likeCount,
      selected: post.likedByMe,
      onPress: () => toggleLike(post),
      ...(onLikesPress ? { onCountPress: onLikesPress, countLabel: "See who liked this" } : {}),
    },
    ...(onCommentsPress
      ? [
          {
            key: "comments",
            label: "comments",
            icon: "message-circle",
            count: post.commentCount,
            onPress: onCommentsPress,
          } satisfies Stat,
        ]
      : []),
    {
      key: "saves",
      label: "saves",
      icon: "bookmark",
      count: post.saveCount,
      selected: post.savedByMe,
      onPress: () => toggleSave("post", post),
    },
  ];
}

/** The save button with its count, for a trip. No screen uses it yet. */
export function tripStats(trip: TripResponse): Stat[] {
  return [
    {
      key: "saves",
      label: "saves",
      icon: "bookmark",
      count: trip.saveCount,
      selected: trip.savedByMe,
      onPress: () => toggleSave("trip", trip),
    },
  ];
}

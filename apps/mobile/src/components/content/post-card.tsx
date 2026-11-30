import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import type { PostResponse } from "shared-types";
import { Icon } from "@/components/icon";
import { AppText } from "@/components/ui/app-text";
import { Avatar } from "@/components/ui/avatar";
import { StarRating } from "@/components/ui/star-rating";
import { formatDate } from "@/utils/local-date";
import { StatRow, type Stat } from "./stat-row";
import { MediaCarousel, type Photo } from "./media-carousel";
import { PhotoDots } from "./photo-dots";
import { ShareAction } from "./share-action";
import { ContentTokens } from "@/constants/content-tokens";
import { PostCardTokens } from "@/constants/post-card-tokens";
import { Spacing } from "@/constants/theme";
import { displayName } from "@/lib/display-name";
import { postPlaceName } from "@/lib/post-location";

export type PostCardProps = {
  post: PostResponse;
  stats?: readonly Stat[];
  /** A tap on the photo or caption: opens the post */
  onPress?: () => void;
  onUserPress?: () => void;
  onShare?: () => void;
  /** Opens who liked the post; shown once it has likes */
  onLikesPress?: () => void;
};

// The space between a 24pt icon and the edge of its 44pt button
const ICON_INSET = (ContentTokens.actionSize - Spacing.four) / 2;

// The stats on the left of the actions row; saves sit on the right by share
const LEFT_STATS = new Set(["likes", "comments"]);

/**
 * A post (Figma "Post card", SAVED-02): who posted it and where, with their
 * rating; the square photos; likes and comments, the page dots, then saves and
 * share; the caption and the date.
 */
export function PostCard({
  post,
  stats,
  onPress,
  onUserPress,
  onShare,
  onLikesPress,
}: PostCardProps) {
  const photos = post.media.filter(
    (item): item is Photo => item.mediaType === "image",
  );
  // The carousel starts over on photo 1 when the photos change (it's keyed by
  // them), so the dots do too, rather than keep the last post's page
  const photoKey = photos.map((photo) => photo.id).join(",");
  const [paged, setPaged] = useState({ photoKey, page: 0 });
  const page = paged.photoKey === photoKey ? paged.page : 0;
  const name = displayName(post.author);
  // No location (#143 POST-4): no pin, just the rating if there is one
  const place = postPlaceName(post);
  const withIcons = stats?.map((stat) => ({
    ...stat,
    icon:
      stat.icon ??
      (stat.key === "likes"
        ? "heart"
        : stat.key === "comments"
          ? "message-circle"
          : stat.key === "saves"
            ? "bookmark"
            : undefined),
  }));
  const left = withIcons?.filter((stat) => LEFT_STATS.has(stat.key)) ?? [];
  const right = withIcons?.filter((stat) => !LEFT_STATS.has(stat.key)) ?? [];

  const author = (
    <>
      <Avatar name={name} uri={post.author.avatarUrl} size="row" />
      <View style={styles.meta}>
        <AppText variant="headline" numberOfLines={1}>
          {name}
        </AppText>
        {(place || post.rating != null) && (
          <View style={styles.placeLine}>
            {place && (
              <>
                <Icon name="map-pin" size={PostCardTokens.pinIcon} color="neutral500" />
                <AppText variant="footnote" color="textSecondary" numberOfLines={1} style={styles.place}>
                  {place}
                </AppText>
              </>
            )}
            {post.rating != null && <StarRating value={post.rating} />}
          </View>
        )}
      </View>
    </>
  );

  return (
    <View style={styles.card}>
      {onUserPress ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`View ${name}'s profile`}
          onPress={onUserPress}
          style={styles.author}
        >
          {author}
        </Pressable>
      ) : (
        <View style={styles.author}>{author}</View>
      )}
      <Pressable
        accessibilityRole={onPress ? "button" : undefined}
        accessibilityLabel={onPress ? `Open ${name}'s post` : undefined}
        disabled={!onPress}
        onPress={onPress}
      >
        <MediaCarousel
          items={photos}
          variant="card"
          onIndexChange={(index) => setPaged({ photoKey, page: index })}
        />
      </Pressable>
      {(stats || onShare || photos.length > 1) && (
        <View style={styles.actions}>
          <View style={styles.side}>{left.length > 0 && <StatRow items={left} />}</View>
          <PhotoDots count={photos.length} index={page} />
          <View style={[styles.side, styles.end]}>
            {right.length > 0 && <StatRow items={right} />}
            {onShare && <ShareAction label="Share post" onPress={onShare} />}
          </View>
        </View>
      )}
      {onLikesPress && post.likeCount > 0 && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`See who liked this post, ${likedBy(post.likeCount)}`}
          onPress={onLikesPress}
          style={styles.likedBy}
        >
          <AppText variant="label">{likedBy(post.likeCount)}</AppText>
        </Pressable>
      )}
      {post.caption && (
        <Pressable disabled={!onPress} onPress={onPress} accessible={false}>
          <AppText numberOfLines={onPress ? 3 : undefined}>{post.caption}</AppText>
        </Pressable>
      )}
      <AppText variant="footnote" color="textSecondary">
        {formatDate(post.visitedOn)}
      </AppText>
    </View>
  );
}

/** "Liked by 3 people", for the link to the likes list */
export const likedBy = (count: number) =>
  `Liked by ${count.toLocaleString()} ${count === 1 ? "person" : "people"}`;

const styles = StyleSheet.create({
  card: {
    width: "100%",
    maxWidth: ContentTokens.maxCardWidth,
    alignSelf: "center",
    gap: Spacing.twelve,
  },
  author: { flexDirection: "row", alignItems: "center", gap: Spacing.twelve },
  meta: { flex: 1, minWidth: 0, gap: Spacing.half },
  placeLine: { flexDirection: "row", alignItems: "center", gap: Spacing.one },
  place: { flexShrink: 1 },
  actions: { flexDirection: "row", alignItems: "center", gap: Spacing.two },
  // Equal sides keep the dots in the middle. Each side reaches past its
  // buttons' 44pt targets so the heart and share icons sit flush, like the frame.
  side: { flex: 1, flexDirection: "row", alignItems: "center", marginLeft: -ICON_INSET },
  end: { justifyContent: "flex-end", gap: Spacing.twelve, marginLeft: 0, marginRight: -ICON_INSET },
  likedBy: {
    alignSelf: "flex-start",
    justifyContent: "center",
    minHeight: ContentTokens.actionSize,
  },
});

import { useState } from "react";
import { Asset } from "expo-asset";
import { Share, View } from "react-native";
import type { PostResponse, TripResponse, UserSummary } from "shared-types";
import { AppText } from "@/components/ui/app-text";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { useToast } from "@/components/ui/toast-provider";
import { UserRow } from "./user-row";
import { StatRow } from "./stat-row";
import { TripCard, TripCardSkeleton } from "./trip-card";
import { ListEmpty } from "./list-states";
import { StoryBubble, StoryBubbleSkeleton } from "@/components/feed/story-bubble";
import { PostCard } from "./post-card";
import { PostGridSkeleton, PostTile } from "./post-tile";
import { MediaCarousel, type Photo } from "./media-carousel";
import { contentStyles } from "./content-styles";

const maya: UserSummary = {
  id: "user_seed_maya",
  username: "mayachen",
  firstName: "Maya",
  lastName: "Chen",
  avatarUrl: null,
};
const previewAssets = [
  Asset.fromModule(require("@/assets/preview/belem-tower.jpg")),
  Asset.fromModule(require("@/assets/preview/lisbon-tram.jpg")),
  Asset.fromModule(require("@/assets/preview/pasteis-de-nata.jpg")),
  Asset.fromModule(require("@/assets/preview/sintra-palace.jpg")),
  Asset.fromModule(require("@/assets/preview/lisbon-panorama.jpg")),
];
const photos: Photo[] = Array.from({ length: 30 }, (_, i) => {
  const asset = previewAssets[i % previewAssets.length];
  return {
    id: `lisbon-${i}`,
    mediaType: "image",
    url: asset.localUri ?? asset.uri,
    width: asset.width,
    height: asset.height,
    durationMs: null,
  };
});
const trip: TripResponse = {
  id: "preview-lisbon",
  owner: maya,
  title: "5 Days in Lisbon",
  destination: "Lisbon, Portugal",
  location: null,
  startDate: "2026-09-12",
  endDate: "2026-09-16",
  status: "published",
  publishedAt: "2026-09-18T15:00:00Z",
  postCount: 6,
  placeCount: 4,
  coverImageUrl: photos[0].url,
  coverMediaId: null,
  saveCount: 3,
  savedByMe: false,
  createdAt: "2026-09-10T12:00:00Z",
  updatedAt: "2026-09-18T15:00:00Z",
};
const post: PostResponse = {
  id: "preview-belem",
  tripId: trip.id,
  author: maya,
  caption: "Got here right at opening. Worth the early start!",
  visitedOn: "2026-09-12",
  // A place from search, so the post can carry a rating (RATE-1)
  location: {
    id: "preview-belem-tower",
    provider: "geoapify",
    providerPlaceId: "preview-belem-tower",
    name: "Belém Tower",
    address: "Av. Brasília, 1400-038 Lisboa",
    latitude: 38.6916,
    longitude: -9.216,
    city: "Lisbon",
    region: "Lisbon",
    countryCode: "PT",
    area: "Belém",
    category: "sightseeing",
    rating: { average: 4.3, count: 12 },
  },
  customLocationName: null,
  rating: 4,
  media: photos.slice(0, 3),
  likeCount: 12,
  saveCount: 2,
  commentCount: 4,
  likedByMe: false,
  savedByMe: false,
  canInteract: true,
  createdAt: "2026-09-12T18:00:00Z",
  updatedAt: "2026-09-12T18:00:00Z",
};

export function ContentPreview() {
  const [following, setFollowing] = useState(false);
  const [many, setMany] = useState(true);
  const [liked, setLiked] = useState(false);
  const [saved, setSaved] = useState(false);
  const { showToast } = useToast();
  const notify = (message: string) => () => showToast({ message });
  const share = async (message: string) => {
    try {
      await Share.share({ message });
    } catch {
      showToast({
        message:
          "Sharing is unavailable. Try opening the preview on your phone.",
      });
    }
  };
  return (
    <View style={contentStyles.preview}>
      <AppText variant="heading">Content components</AppText>
      <AppText variant="supporting">IconButton</AppText>
      <View style={contentStyles.cardHeader}>
        <IconButton
          icon="heart"
          selectedIcon="heart-filled"
          selected={liked}
          count={Number(liked)}
          accessibilityLabel={liked ? "Unlike example" : "Like example"}
          onPress={() => setLiked((value) => !value)}
        />
        <IconButton
          icon="message-circle"
          accessibilityLabel="Comment example"
          onPress={notify("Comment selected.")}
        />
        <IconButton
          icon="chevron-right"
          color="black"
          variant="surface"
          accessibilityLabel="Next example"
          onPress={notify("Next selected.")}
        />
        <IconButton
          icon="chevron-left"
          disabled
          accessibilityLabel="Previous example (disabled)"
        />
      </View>
      <View style={contentStyles.cardHeader}>
        <IconButton
          icon="bookmark"
          selectedIcon="bookmark-filled"
          selected={saved}
          accessibilityLabel={saved ? "Unsave example" : "Save example"}
          onPress={() => setSaved((value) => !value)}
        />
        <IconButton
          icon="send"
          accessibilityLabel="Share example"
          onPress={() => {
            void share("Explore Lisbon with YUJI");
          }}
        />
        <IconButton
          icon="x"
          accessibilityLabel="Close example"
          onPress={notify("Close selected.")}
        />
        <IconButton
          icon="ellipsis"
          accessibilityLabel="More options example"
          onPress={notify("More options selected.")}
        />
      </View>
      <AppText variant="supporting">UserRow</AppText>
      <UserRow
        user={maya}
        onPress={notify("Maya profile selected.")}
        action={{
          title: following ? "Following" : "Follow",
          variant: "secondary",
          onPress: () => setFollowing((value) => !value),
        }}
      />
      <UserRow
        user={{
          ...maya,
          firstName: "Alexandra",
          lastName: "Rivera-Chen",
          username: "alexandra_travels_the_world",
        }}
      />
      <AppText variant="supporting">StatRow</AppText>
      <StatRow
        items={[
          {
            key: "followers",
            label: "followers",
            count: 248,
            onPress: notify("Followers selected."),
          },
          {
            key: "following",
            label: "following",
            count: 84,
            onPress: notify("Following selected."),
          },
        ]}
      />
      {/* onCountPress: the heart likes, the count opens who liked it. At 0 the count isn't a target. */}
      <StatRow
        items={[
          {
            key: "likes",
            label: "likes",
            icon: "heart",
            count: 12 + Number(liked),
            selected: liked,
            onPress: () => setLiked((value) => !value),
            onCountPress: notify("Likes selected."),
            countLabel: "See who liked this",
          },
          {
            key: "no-likes",
            label: "likes",
            icon: "heart",
            count: 0,
            onPress: notify("Like selected."),
            onCountPress: notify("Likes selected."),
            countLabel: "See who liked this",
          },
        ]}
      />
      <AppText variant="supporting">ListEmpty, cards loading (Saved)</AppText>
      <ListEmpty list={LOADING} cards title="" />
      <AppText variant="supporting">ListEmpty, badge (Saved)</AppText>
      <ListEmpty
        badge
        icon="bookmark-outline"
        title="No saved trips yet"
        description="Tap the bookmark on a trip to keep it here."
      />
      <AppText variant="supporting">TripCard, compact (Saved)</AppText>
      <TripCard trip={trip} variant="compact" onPress={notify("Lisbon itinerary selected.")} />
      <AppText variant="supporting">TripCard</AppText>
      <TripCard
        trip={trip}
        onShare={() => {
          void share(trip.title);
        }}
        likeCount={1240}
        wheelPosts={photos.slice(0, 5).map((photo, i) => ({
          id: `preview-wheel-${i}`,
          photoUrl: photo.url,
          placeName: ["Belém Tower", "Tram 28", "LX Factory", "Alfama", "Sintra"][i],
          visitedOn: `2026-09-1${2 + i}`,
        }))}
        onPostPress={(post) => showToast({ message: `Selected ${post.placeName}` })}
        onPress={notify("Lisbon itinerary selected.")}
      />
      <TripCard
        trip={{
          ...trip,
          id: "preview-draft",
          status: "draft",
          publishedAt: null,
          coverImageUrl: null,
          title: "Porto long weekend",
          destination: "Porto, Portugal",
          postCount: 0,
          placeCount: 0,
        }}
      />
      <TripCardSkeleton />
      <AppText variant="supporting">StoryBubble</AppText>
      <View style={[contentStyles.cardHeader, { flexWrap: "wrap" }]}>
        <StoryBubble state="own" label="Your story" accessibilityLabel="Your story" onPress={notify("Your story selected.")} onAddPress={notify("New story selected.")} />
        <StoryBubble state="unseen" label="Maya" accessibilityLabel="Maya's story" onPress={notify("Maya's story selected.")} />
        <StoryBubble state="seen" label="Priya" accessibilityLabel="Priya's story, seen" onPress={notify("Priya's story selected.")} />
        <StoryBubble state="posting" label="Posting…" accessibilityLabel="Posting your story" />
        <StoryBubble state="failed" label="Try again" accessibilityLabel="Your story didn't post" onPress={notify("Failed story selected.")} />
        <StoryBubbleSkeleton />
      </View>
      <AppText variant="supporting">PostCard</AppText>
      <PostCard
        post={post}
        onShare={() => {
          void share(`${post.location?.name}: ${post.caption}`);
        }}
        onPress={notify("Belém post selected.")}
        stats={[
          {
            key: "likes",
            label: "likes",
            selected: liked,
            count: 248 + Number(liked),
            onPress: () => setLiked((value) => !value),
          },
          {
            key: "comments",
            label: "comments",
            count: 31,
            onPress: notify("Comments selected."),
          },
        ]}
      />
      <AppText variant="supporting">PostTile · several photos, one photo, no photo, loading</AppText>
      <View style={contentStyles.cardHeader}>
        <PostTile post={post} size={96} onPress={notify("Belém tile selected.")} />
        <PostTile post={{ ...post, id: "preview-one-photo", media: post.media.slice(0, 1) }} size={96} />
        <PostTile post={{ ...post, id: "preview-no-photo", media: [] }} size={96} />
      </View>
      <PostGridSkeleton size={96} rows={1} />
      <AppText variant="supporting">Carousel · 1 photo</AppText>
      <MediaCarousel items={photos.slice(0, 1)} />
      <AppText variant="supporting">
        Carousel · {many ? "30 photos" : "1 photo"}
      </AppText>
      <Button
        title={many ? "Switch to 1 photo" : "Switch to 30 photos"}
        variant="secondary"
        onPress={() => setMany((value) => !value)}
      />
      <MediaCarousel items={many ? photos : photos.slice(0, 1)} />
      <AppText variant="supporting">Empty and unavailable media</AppText>
      <MediaCarousel items={[]} />
      <MediaCarousel items={[{ ...photos[0], url: "" }]} />
    </View>
  );
}

// ListEmpty's first load, for its skeletons
const LOADING = {
  isPending: true,
  isError: false,
  error: null,
  refetch: () => Promise.reject(new Error("unused")),
  isFetchingNextPage: false,
  isFetchNextPageError: false,
  fetchNextPage: () => Promise.reject(new Error("unused")),
} as const;

import type { PaginatedResponse } from "./index.js";
import type { TripResponse } from "./content.js";

// Home feed (#26 FEED-1). See docs/architecture/feed.md.

/**
 * The feed types GET /api/feed accepts. `friends` is the MVP feed; `local` is
 * post-MVP and returns an empty page for now. FYP has its own endpoint (#118).
 */
export type FeedType = "friends" | "local";

/** One post in a feed card's wheel */
export type FeedWheelPost = {
  id: string;
  /** The post's first photo */
  photoUrl: string;
  /** The post's place (a place from search, dropped pin or custom name), or null */
  placeName: string | null;
  visitedOn: string; // YYYY-MM-DD
};

/** One trip card in the feed: everything the card shows, so it needs no other request */
export type FeedItem = {
  /**
   * The trip, with saveCount and savedByMe for the save button. Its
   * coverImageUrl is the big photo: the trip's cover, else its first post's
   * first photo.
   */
  trip: TripResponse;
  /** Every like on the trip's posts, summed. The card's heart; not tappable. */
  likeCount: number;
  /**
   * The wheel: the trip's first 5 posts that have a photo, in trip order. Not
   * every post: `trip.postCount` is the real total, and the trip page pages
   * through them all.
   */
  wheelPosts: FeedWheelPost[];
};

/** GET /api/feed?type=friends&cursor=&limit= */
export type FeedResponse = PaginatedResponse<FeedItem>;

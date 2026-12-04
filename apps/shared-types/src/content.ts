import type { UserSummary } from "./index.js";
import type { LocationResponse } from "./locations.js";
import type { TripRole } from "./collaboration.js";

// Trip and post contracts (docs/architecture/itinerary-schema.md).

export type TripStatus = "draft" | "published";

export type TripResponse = {
  id: string;
  owner: UserSummary;
  title: string;
  /** Display text for where the trip is. Free text on trips made before `location` existed. */
  destination: string;
  /** The place picked in New trip (a city, region or country), or null on older trips (#163) */
  location: LocationResponse | null;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  status: TripStatus;
  publishedAt: string | null;
  postCount: number;
  /** Posts with a location, each place counted once (a post with no location isn't a place) */
  placeCount: number;
  /** The trip photo the owner picked, else the first post's first photo */
  coverImageUrl: string | null;
  /** The photo (MediaResponse.id) the owner picked as the trip photo; null means the default */
  coverMediaId: string | null;
  saveCount: number;
  /** Whether the viewer has saved this trip */
  savedByMe: boolean;
  /**
   * The viewer's role on a shared trip (#131 COLLAB-1): 'owner',
   * 'collaborator', or null for everyone else. Set on every trip response
   * since #133 COLLAB-2. Optional so other shapes that embed a trip don't
   * have to send it.
   */
  myRole?: TripRole | null;
  createdAt: string;
  updatedAt: string;
};

// GET /api/me/trips/active?date=YYYY-MM-DD
export type ActiveTripsResponse = {
  items: TripResponse[];
};

// POST /api/trips
export type CreateTripRequest = {
  title: string; // 1-100 characters
  destination: string; // 1-100 characters
  /** From POST /api/locations/resolve; must be a place from search, not a pin */
  locationId?: string | null;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
};

// PATCH /api/trips/:id. locationId and coverMediaId can be cleared with null;
// the rest reject null.
export type UpdateTripRequest = Partial<Omit<CreateTripRequest, "locationId">> & {
  locationId?: string | null;
  /** One of this trip's photos (MediaResponse.id), or null for the default */
  coverMediaId?: string | null;
};

export type MediaType = "image" | "video";

export type MediaResponse = {
  id: string;
  mediaType: MediaType;
  url: string;
  width: number | null;
  height: number | null;
  durationMs: number | null;
};

// At most one of location and customLocationName is set. Both are null for a
// post with no location (#143 POST-4).
export type PostResponse = {
  id: string;
  tripId: string;
  author: UserSummary;
  caption: string | null;
  visitedOn: string; // YYYY-MM-DD
  location: LocationResponse | null;
  customLocationName: string | null;
  rating: number | null; // 1-5 stars for the place; always null without a location
  media: MediaResponse[]; // carousel order
  likeCount: number;
  saveCount: number;
  /** Every comment on the post, replies included */
  commentCount: number;
  /** Whether the viewer has liked this post */
  likedByMe: boolean;
  /** Whether the viewer has saved this post */
  savedByMe: boolean;
  /**
   * Whether the viewer can like, comment on and save this post. False for a
   * collaborator on a draft: likes, comments and saves open once it's published.
   */
  canInteract: boolean;
  createdAt: string;
  updatedAt: string;
};

// POST /api/posts. The location is optional: at most one of locationId and
// customLocationName, and a rating only with a locationId. locationId can be
// a dropped pin from POST /api/locations/resolve, if this user dropped it and
// no other post or story uses it.
export type CreatePostRequest = {
  tripId: string;
  visitedOn: string; // YYYY-MM-DD, within the trip's dates
  caption?: string | null; // up to 2,200 characters
  locationId?: string; // a place from search or a dropped pin
  customLocationName?: string; // 1-100 characters
  rating?: number | null; // 1-5 stars for the place
  media: CreatePostMedia[]; // 1-30, carousel order
};

// PATCH /api/posts/:id. Every field is optional. Sending locationId or
// customLocationName replaces the other, and { locationId: null,
// customLocationName: null } removes the location. A lone null is a 400.
// Switching to a custom name or no location clears the rating.
export type UpdatePostRequest = {
  visitedOn?: string;
  caption?: string | null;
  locationId?: string | null;
  customLocationName?: string | null;
  rating?: number | null; // null clears it
  media?: CreatePostMedia[]; // replaces the whole list
};

export type CreatePostMedia = {
  s3Key: string;
  mediaType: MediaType;
  width?: number;
  height?: number;
  durationMs?: number; // videos only (#53)
};

// Likes and saves (#49 INT-1). See docs/architecture/likes-and-saves.md.

/** Returned by POST and DELETE /api/posts/:id/like */
export type LikeStatusResponse = {
  liked: boolean;
  likeCount: number;
};

/** One row of GET /api/posts/:id/likes, newest like first */
export type PostLikerResponse = UserSummary & {
  /** Whether the viewer follows this user */
  isFollowing: boolean;
  likedAt: string;
};

/** Returned by POST and DELETE /api/trips/:id/save and /api/posts/:id/save */
export type SaveStatusResponse = {
  saved: boolean;
  saveCount: number;
};

// Comments (#50 INT-2). See docs/architecture/comments.md.

/** A comment or reply. Used by POST /api/posts/:id/comments and the comment lists. */
export type CommentResponse = {
  id: string;
  postId: string;
  /** null for a top-level comment, else the top-level comment it's under */
  parentCommentId: string | null;
  author: UserSummary;
  /** The @mention on a reply to a reply, or null */
  replyTo: UserSummary | null;
  /** 1 to 500 characters */
  body: string;
  /** Replies under a top-level comment. Always 0 for a reply. */
  replyCount: number;
  createdAt: string;
};

/** Body of POST /api/posts/:id/comments */
export type CreateCommentRequest = {
  /** 1 to 500 characters, after trimming */
  body: string;
  /** The comment being replied to. A reply to a reply goes under the same top-level comment. */
  parentCommentId?: string;
};

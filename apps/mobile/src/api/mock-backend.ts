// The fake API behind the withMock wrappers in src/api/*.ts: in-memory trips,
// posts, places and stories, seeded on first use. Every endpoint here is live,
// so these only run with EXPO_PUBLIC_API_MOCKS=all.
import type {
  ActiveTripsResponse,
  CreatePostRequest,
  CreateStoryRequest,
  CreateTripRequest,
  FeedItem,
  FeedResponse,
  FeedType,
  GeocodeResponse,
  LocationCategory,
  LocationResponse,
  PaginatedResponse,
  PlaceFeatureType,
  PlaceSearchScope,
  PlaceSuggestion,
  PostResponse,
  ProviderPlace,
  ResolveLocationRequest,
  ResolveLocationResponse,
  StoriesFeedResponse,
  StoryGroup,
  StoryResponse,
  TripResponse,
  TripStoriesResponse,
  UpdatePostRequest,
  UserSummary,
  UpdateTripRequest,
} from 'shared-types';

import { mockLocations } from '@/lib/places/mock-locations';
import { mockDelay, mockError, mockPage } from '@/api/mock';
import type { CurrentUser } from '@/lib/current-user';
import { countPlaces } from '@/lib/post-location';
import { defaultTripPhoto } from '@/lib/trips';
import { addDays, isDateWithin, todayLocalIso } from '@/utils/local-date';

export const me: CurrentUser = {
  id: 'user_mock',
  username: 'mock.traveler',
  firstName: 'Mock',
  lastName: 'Traveler',
  avatarUrl: null,
};

const trips: TripResponse[] = [];
const posts: PostResponse[] = [];
const stories: StoryResponse[] = [];
let seeded = false;
let nextId = 1;

function mockId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${nextId++}`;
}

function mockTrip(title: string, destination: string, startDate: string, endDate: string): TripResponse {
  const now = new Date().toISOString();
  return {
    id: mockId('trip'),
    owner: me,
    title,
    destination,
    location: null,
    startDate,
    endDate,
    status: 'draft',
    publishedAt: null,
    postCount: 0,
    placeCount: 0,
    coverImageUrl: null,
    coverMediaId: null,
    saveCount: 0,
    savedByMe: false,
    // Like the API, which sets it on every trip it returns
    myRole: 'owner',
    createdAt: now,
    updatedAt: now,
  };
}

/** A place from search, for other features' mocks */
export function mockLocation(name: string, city: string, latitude: number, longitude: number): LocationResponse {
  const fixture = mockLocations.find(place => place.name === name && place.city === city);
  if (fixture) return { ...fixture };
  return {
    id: mockId('loc'),
    provider: 'geoapify',
    providerPlaceId: mockId('osm'),
    name,
    address: null,
    latitude,
    longitude,
    city,
    region: null,
    countryCode: 'PT',
    area: null,
    category: null,
    rating: null,
  };
}

function mockPost(
  trip: TripResponse,
  visitedOn: string,
  caption: string | null,
  location: LocationResponse | string,
  photoIds: number[], // picsum.photos image IDs
): PostResponse {
  const now = new Date(Date.now() + nextId).toISOString();
  return {
    id: mockId('post'),
    tripId: trip.id,
    // A post's author is always its trip's owner
    author: trip.owner,
    caption,
    visitedOn,
    location: typeof location === 'string' ? null : location,
    customLocationName: typeof location === 'string' ? location : null,
    rating: null,
    media: photoIds.map((photoId) => ({
      id: mockId('media'),
      mediaType: 'image',
      url: `https://picsum.photos/id/${photoId}/900/1200`,
      width: 900,
      height: 1200,
      durationMs: null,
    })),
    likeCount: 0,
    saveCount: 0,
    commentCount: 0,
    likedByMe: false,
    savedByMe: false,
    canInteract: true,
    createdAt: now,
    updatedAt: now,
  };
}

// The API derives postCount, placeCount and coverImageUrl, so the mocks do too
function refreshDerived(trip: TripResponse) {
  const tripPosts = postsForTrip(trip.id);
  trip.postCount = tripPosts.length;
  trip.placeCount = countPlaces(tripPosts);
  trip.coverImageUrl = tripPosts.find((post) => post.media.length > 0)?.media[0].url ?? null;
}

function postsForTrip(tripId: string): PostResponse[] {
  return posts
    .filter((post) => post.tripId === tripId)
    .sort((a, b) => a.visitedOn.localeCompare(b.visitedOn) || a.createdAt.localeCompare(b.createdAt));
}

// One active draft with posts, one published trip, and one empty draft
function seed() {
  if (seeded) return;
  seeded = true;
  const today = todayLocalIso();

  const lisbon = mockTrip('Lisbon weekend', 'Lisbon, Portugal', addDays(today, -2), addDays(today, 1));
  const belem = mockLocation('Pastéis de Belém', 'Lisbon', 38.697464, -9.203213);
  const pena = mockLocation('Pena Palace', 'Sintra', 38.787586, -9.390616);
  const cascais = mockLocation('Praia da Rainha', 'Cascais', 38.696392, -9.420598);
  posts.push(
    mockPost(lisbon, lisbon.startDate, 'Six pastéis between the two of us. No regrets.', belem, [431, 429]),
    mockPost(lisbon, addDays(lisbon.startDate, 1), 'Tram 28 all the way up to Graça.', 'Miradouro da Graça', [1047]),
    mockPost(lisbon, today, 'Fog lifted right as we got to the top.', pena, [1040, 1039, 416]),
    mockPost(lisbon, today, 'Back down the hill for lunch.', pena, [1018]),
    mockPost(lisbon, today, null, cascais, [1050]),
  );

  const copenhagen = mockTrip('Copenhagen in spring', 'Copenhagen, Denmark', addDays(today, -60), addDays(today, -55));
  copenhagen.status = 'published';
  copenhagen.publishedAt = new Date(Date.now() - 50 * 24 * 60 * 60 * 1000).toISOString();
  posts.push(
    mockPost(copenhagen, copenhagen.startDate, 'Nyhavn before the crowds.', 'Nyhavn', [164]),
    mockPost(copenhagen, addDays(copenhagen.startDate, 2), 'Bikes everywhere.', 'Nørrebro', [211]),
  );

  const kyoto = mockTrip('Kyoto, someday', 'Kyoto, Japan', addDays(today, 40), addDays(today, 46));

  trips.push(lisbon, copenhagen, kyoto);
  trips.forEach(refreshDerived);

  seedStories(lisbon, copenhagen, pena);
}

const HOUR_MS = 60 * 60 * 1000;
const STORY_LIFETIME_MS = 24 * HOUR_MS;

export const maya: UserSummary = { id: 'user_maya', username: 'maya.chen', firstName: 'Maya', lastName: 'Chen', avatarUrl: null };
export const priya: UserSummary = { id: 'user_priya', username: 'priya.k', firstName: 'Priya', lastName: 'Kumar', avatarUrl: null };
export const leo: UserSummary = { id: 'user_leo', username: 'leo.k', firstName: 'Leo', lastName: 'Kowalski', avatarUrl: null };

type MockStory = {
  owner: UserSummary;
  hoursAgo: number;
  photoId: number; // picsum.photos image ID
  text?: string;
  location?: LocationResponse | string;
  trip?: TripResponse;
  /** The trip on someone else's draft, which the API hides (only tripId is sent) */
  hiddenTripId?: string;
  storyDate?: string;
};

function mockStory(story: MockStory): StoryResponse {
  const createdAt = new Date(Date.now() - story.hoursAgo * HOUR_MS);
  return {
    id: mockId('story'),
    owner: story.owner,
    tripId: story.trip?.id ?? story.hiddenTripId ?? null,
    trip: story.trip ? { id: story.trip.id, title: story.trip.title } : null,
    text: story.text ?? null,
    location: typeof story.location === 'object' ? story.location : null,
    customLocationName: typeof story.location === 'string' ? story.location : null,
    imageUrl: `https://picsum.photos/id/${story.photoId}/900/1600`,
    // A story with a trip always stays on it (#162)
    keepOnTrip: Boolean(story.trip ?? story.hiddenTripId),
    storyDate: story.storyDate ?? todayLocalIso(),
    expiresAt: new Date(createdAt.getTime() + STORY_LIFETIME_MS).toISOString(),
    createdAt: createdAt.toISOString(),
  };
}

// The stories bar: Maya on a draft trip (link hidden), Priya on a published
// trip, and the mock user's own kept story. Plus an expired kept story, which
// only shows on the Lisbon trip page.
function seedStories(lisbon: TripResponse, copenhagen: TripResponse, pena: LocationResponse) {
  const today = todayLocalIso();
  stories.push(
    mockStory({ owner: maya, hoursAgo: 5, photoId: 1036, text: 'Golden hour in Alfama', location: 'Miradouro de Santa Luzia', hiddenTripId: 'trip-maya-draft' }),
    mockStory({ owner: maya, hoursAgo: 2, photoId: 1043, hiddenTripId: 'trip-maya-draft' }),
    mockStory({ owner: priya, hoursAgo: 8, photoId: 1015, text: 'Still thinking about this view', trip: copenhagen }),
    mockStory({ owner: priya, hoursAgo: 7, photoId: 1067 }),
    mockStory({ owner: me, hoursAgo: 1, photoId: 1040, text: 'Made it to the top', location: pena, trip: lisbon }),
    mockStory({ owner: me, hoursAgo: 30, photoId: 1047, text: 'First tram of the trip', location: 'Tram 28', trip: lisbon, storyDate: addDays(today, -1) }),
  );
}

function isActiveStory(story: StoryResponse): boolean {
  return new Date(story.expiresAt).getTime() > Date.now();
}

// Everyone in the mocks is followed, so every active story shows
export async function mockGetStoriesFeed(): Promise<StoriesFeedResponse> {
  await mockDelay();
  seed();
  const byOwner = new Map<string, StoryGroup>();
  const active = stories.filter(isActiveStory).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  for (const story of active) {
    const group = byOwner.get(story.owner.id) ?? { owner: story.owner, stories: [] };
    group.stories.push(story);
    byOwner.set(story.owner.id, group);
  }
  const latest = (group: StoryGroup) => group.stories[group.stories.length - 1].createdAt;
  const items = [...byOwner.values()].sort((a, b) => latest(b).localeCompare(latest(a)));
  return { items, nextCursor: null };
}

// Friends feed (#26 FEED-1): Maya's and Priya's published trips, which open on
// the trip page like any other trip
let feedSeeded = false;

function seedFeed() {
  if (feedSeeded) return;
  feedSeeded = true;
  seed();
  const today = todayLocalIso();
  const daysAgoIso = (days: number) => new Date(Date.now() - days * 24 * HOUR_MS).toISOString();

  const porto = mockOthersTrip(maya, 'Porto by the river', 'Porto, Portugal', addDays(today, -12), addDays(today, -10));
  posts.push(
    mockPost(porto, porto.startDate, 'Crossing Dom Luís I at sunset.', 'Ponte Luís I', [1040, 1039]),
    mockPost(porto, addDays(porto.startDate, 1), 'Every wall is a painting here.', 'São Bento Station', [1047]),
    mockPost(porto, addDays(porto.startDate, 2), null, 'Livraria Lello', [1018]),
  );

  const kyoto = mockOthersTrip(priya, 'Kyoto in autumn', 'Kyoto, Japan', addDays(today, -30), addDays(today, -26));
  posts.push(
    mockPost(kyoto, kyoto.startDate, 'Fushimi Inari before 7am. Worth it.', 'Fushimi Inari Taisha', [1015, 1036]),
    mockPost(kyoto, addDays(kyoto.startDate, 2), 'The bamboo grove is quieter than you think.', 'Arashiyama', [1043]),
  );

  // Some likes, so the cards' hearts aren't all 0
  postsForTrip(porto.id).forEach((post, i) => (post.likeCount = [128, 64, 41][i] ?? 0));
  postsForTrip(kyoto.id).forEach((post, i) => (post.likeCount = [96, 57][i] ?? 0));

  porto.status = 'published';
  porto.publishedAt = daysAgoIso(9);
  kyoto.status = 'published';
  kyoto.publishedAt = daysAgoIso(25);
  [porto, kyoto].forEach(refreshDerived);
}

/** A stored trip, e.g. one saved from the feed, so other mocks can change its counts */
export function mockFindTrip(id: string): TripResponse | undefined {
  seed();
  seedFeed();
  return trips.find((trip) => trip.id === id);
}

// Who the mock user follows, for the Friends feed. The profile mocks
// (api/profiles.ts) keep it in step when you follow or unfollow someone.
const followedIds = new Set<string>([maya.id, priya.id]);

export function mockSetFollowing(userId: string, following: boolean) {
  if (following) followedIds.add(userId);
  else followedIds.delete(userId);
}

// Published trips from people the mock user follows, newest publish first.
// Local is empty, like the API.
export async function mockGetFeed(type: FeedType, cursor: string | null, limit: number): Promise<FeedResponse> {
  await mockDelay();
  if (type === 'local') return { items: [], nextCursor: null };
  seedFeed();
  const items = trips
    .filter((trip) => followedIds.has(trip.owner.id) && trip.status === 'published')
    .sort((a, b) => (b.publishedAt ?? '').localeCompare(a.publishedAt ?? ''))
    .map((trip) => feedItem(trip));
  return mockPage(items, cursor, limit);
}

// The API's feed card (apps/api/src/feed/feed.service.ts): the summed likes,
// and the first 5 posts with a photo for the wheel
function feedItem(trip: TripResponse): FeedItem {
  const tripPosts = postsForTrip(trip.id);
  return {
    trip: { ...trip },
    likeCount: tripPosts.reduce((total, post) => total + post.likeCount, 0),
    wheelPosts: tripPosts.flatMap((post) => {
      const photo = post.media.find((media) => media.mediaType === 'image');
      return photo
        ? [
            {
              id: post.id,
              photoUrl: photo.url,
              placeName: post.location?.name ?? post.customLocationName,
              visitedOn: post.visitedOn,
            },
          ]
        : [];
    }).slice(0, 5),
  };
}

export async function mockGetTripStories(tripId: string): Promise<TripStoriesResponse> {
  await mockDelay();
  findOwnTrip(tripId);
  const items = stories
    .filter((story) => story.tripId === tripId && story.keepOnTrip)
    .sort((a, b) => a.storyDate.localeCompare(b.storyDate) || a.createdAt.localeCompare(b.createdAt));
  return { items, nextCursor: null };
}

export async function mockDeleteStory(id: string): Promise<void> {
  await mockDelay();
  seed();
  const index = stories.findIndex((story) => story.id === id && story.owner.id === me.id);
  if (index === -1) mockError(404, 'Story not found');
  stories.splice(index, 1);
}

function findOwnTrip(id: string): TripResponse {
  seed();
  const trip = trips.find((t) => t.id === id);
  if (!trip) mockError(404, 'Trip not found');
  return trip;
}

// Only your own trips: collaborators can't post to a shared trip (#129 DOC-3)
export async function mockGetActiveTrips(date: string): Promise<ActiveTripsResponse> {
  await mockDelay();
  seed();
  return {
    items: trips.filter(
      (trip) =>
        trip.owner.id === me.id && trip.status === 'draft' && isDateWithin(date, trip.startDate, trip.endDate),
    ),
  };
}

/** The mock user's own seeded trips, for other features' mocks */
export function mockOwnTrips(): TripResponse[] {
  seed();
  return trips.filter((trip) => trip.owner.id === me.id);
}

/**
 * Someone else's trip, for other features' mocks (the invites in
 * api/notifications.ts). It opens on the trip page, but stays out of the mock
 * user's own lists.
 */
export function mockOthersTrip(
  owner: UserSummary,
  title: string,
  destination: string,
  startDate: string,
  endDate: string,
): TripResponse {
  seed();
  const trip = { ...mockTrip(title, destination, startDate, endDate), owner, myRole: owner.id === me.id ? ('owner' as const) : null };
  trips.push(trip);
  return trip;
}

export async function mockCreateTrip(body: CreateTripRequest): Promise<TripResponse> {
  await mockDelay();
  seed();
  if (body.endDate < body.startDate) {
    mockError(400, 'endDate must not be before startDate');
  }
  const trip = mockTrip(body.title, body.destination, body.startDate, body.endDate);
  // The place picked in New trip (#163), from mock place search
  trip.location = body.locationId ? (mockResolvedLocation(body.locationId) ?? null) : null;
  trips.unshift(trip);
  return { ...trip };
}

export async function mockGetTrip(id: string): Promise<TripResponse> {
  await mockDelay();
  return { ...findOwnTrip(id) };
}

// A user's own trips, newest start date first like the API. The profile
// grid and the post composer's picker page through this for the signed-in
// user (listUserTrips), so trips made with mockCreateTrip show in both (#152).
export function mockUserTrips(userId: string): TripResponse[] {
  seed();
  return trips
    .filter((trip) => trip.owner.id === userId)
    .sort((a, b) => b.startDate.localeCompare(a.startDate))
    .map((trip) => ({ ...trip }));
}

export async function mockUpdateTrip(id: string, body: UpdateTripRequest): Promise<TripResponse> {
  await mockDelay();
  const trip = findOwnTrip(id);
  const startDate = body.startDate ?? trip.startDate;
  const endDate = body.endDate ?? trip.endDate;
  if (endDate < startDate) {
    mockError(400, 'endDate must not be before startDate');
  }
  if (postsForTrip(id).some((post) => !isDateWithin(post.visitedOn, startDate, endDate))) {
    mockError(400, 'Some posts would fall outside the new dates');
  }
  const { locationId, coverMediaId, ...fields } = body;
  if (locationId !== undefined) {
    trip.location = locationId ? (mockResolvedLocation(locationId) ?? null) : null;
  }
  // Like the API (#163): one of this trip's photos, else back to the first post's first photo
  if (coverMediaId !== undefined) {
    const photos = postsForTrip(id).flatMap((post) => post.media.filter((media) => media.mediaType === 'image'));
    const picked = coverMediaId ? photos.find((media) => media.id === coverMediaId) : undefined;
    if (coverMediaId && !picked) mockError(400, "coverMediaId must be one of this trip's photos");
    trip.coverMediaId = coverMediaId;
    trip.coverImageUrl = (picked ?? defaultTripPhoto(postsForTrip(id)))?.url ?? null;
  }
  Object.assign(trip, fields, { updatedAt: new Date().toISOString() });
  return { ...trip };
}

export async function mockDeleteTrip(id: string): Promise<void> {
  await mockDelay();
  findOwnTrip(id);
  trips.splice(trips.findIndex((t) => t.id === id), 1);
  for (let i = posts.length - 1; i >= 0; i--) {
    if (posts[i].tripId === id) posts.splice(i, 1);
  }
}

export async function mockPublishTrip(id: string): Promise<TripResponse> {
  await mockDelay();
  const trip = findOwnTrip(id);
  if (trip.status === 'published') return { ...trip };
  if (postsForTrip(id).length === 0) {
    mockError(400, 'A trip needs at least one post before it can be published');
  }
  trip.status = 'published';
  trip.publishedAt = new Date().toISOString();
  return { ...trip };
}

export async function mockGetTripPosts(tripId: string): Promise<PaginatedResponse<PostResponse>> {
  await mockDelay();
  findOwnTrip(tripId);
  // Copies, like the API's fresh JSON: the edit mocks change the stored posts in place,
  // and a cached copy that changes under React's memoization shows stale counts
  return { items: postsForTrip(tripId).map((post) => ({ ...post })), nextCursor: null };
}

const MOCK_UPLOAD_PHOTO_IDS = [1015, 1036, 1043, 1050, 1067];

// Counts code points, the way Postgres does
function textLength(text: string): number {
  return [...text].length;
}

export async function mockCreatePost(body: CreatePostRequest): Promise<PostResponse> {
  await mockDelay();
  const trip = findOwnTrip(body.tripId);
  if (body.media.length < 1 || body.media.length > 30) {
    mockError(400, 'media must contain 1 to 30 items');
  }
  if (!isDateWithin(body.visitedOn, trip.startDate, trip.endDate)) {
    mockError(400, "visitedOn must be within the trip's dates");
  }
  // Like the API (#143 POST-4): the location is optional, but not both kinds
  if (body.locationId != null && body.customLocationName != null) {
    mockError(400, 'Send at most one of locationId and customLocationName');
  }
  assertCustomName(body.customLocationName);
  if (body.rating != null && body.locationId == null) mockCantRate(body.customLocationName);
  assertRating(body.rating);
  if (body.caption && textLength(body.caption) > 2200) {
    mockError(400, 'caption must be at most 2200 characters');
  }
  const location = body.locationId ? resolvedLocations.get(body.locationId) : undefined;
  if (body.locationId && !location) mockError(400, 'Location not found');
  if (location) assertPinUnused(location);

  const now = new Date().toISOString();
  const post: PostResponse = {
    id: mockId('post'),
    tripId: trip.id,
    author: me,
    caption: body.caption?.trim() || null,
    visitedOn: body.visitedOn,
    location: location ?? null,
    customLocationName: body.customLocationName?.trim() ?? null,
    rating: body.rating ?? null,
    // Uploads never really happen in mock mode, so show stock photos
    media: body.media.map((item, i) => ({
      id: mockId('media'),
      mediaType: item.mediaType,
      url: `https://picsum.photos/id/${MOCK_UPLOAD_PHOTO_IDS[(posts.length + i) % MOCK_UPLOAD_PHOTO_IDS.length]}/900/1200`,
      width: item.width ?? null,
      height: item.height ?? null,
      durationMs: item.durationMs ?? null,
    })),
    likeCount: 0,
    saveCount: 0,
    commentCount: 0,
    likedByMe: false,
    savedByMe: false,
    canInteract: true,
    createdAt: now,
    updatedAt: now,
  };
  posts.push(post);
  refreshDerived(trip);
  return post;
}

// Only your own posts exist in the mocks, so a missing post is the API's 404
function findOwnPost(id: string): PostResponse {
  seed();
  const post = posts.find((p) => p.id === id);
  if (!post) mockError(404, 'Post not found');
  return post;
}

/** The stored post itself, so the like and save mocks can count on trip posts too */
export function mockFindTripPost(id: string): PostResponse | undefined {
  seed();
  return posts.find((p) => p.id === id);
}

export async function mockGetPost(id: string): Promise<PostResponse> {
  await mockDelay();
  return { ...findOwnPost(id) };
}

// The API's location and rating rules for posts (#143 POST-4)
function assertCustomName(name: string | null | undefined) {
  if (name == null) return;
  const trimmed = name.trim();
  if (!trimmed || textLength(trimmed) > 100) mockError(400, 'customLocationName must be 1 to 100 characters');
}

function assertRating(rating: number | null | undefined) {
  if (rating != null && (!Number.isInteger(rating) || rating < 1 || rating > 5)) {
    mockError(400, 'rating must be a whole number from 1 to 5');
  }
}

function mockCantRate(customLocationName: string | null | undefined): never {
  mockError(
    400,
    customLocationName != null
      ? "A post with only a custom location name can't be rated. Pick a place or drop a pin."
      : "A post with no location can't be rated. Pick a place or drop a pin.",
  );
}

// PATCH /api/posts/:id. Like the API: either location field replaces the
// other, both null removes it (a lone null is a 400), and moving to a custom
// name or no location clears the rating. A pin the post moved off is deleted,
// like the API's trigger. The mock doesn't keep place rating totals.
export async function mockUpdatePost(id: string, body: UpdatePostRequest): Promise<PostResponse> {
  await mockDelay();
  const post = posts.find((p) => p.id === id);
  if (!post) mockError(404, 'Post not found');
  const trip = findOwnTrip(post.tripId);

  const { locationId, customLocationName } = body;
  if (locationId != null && customLocationName != null) {
    mockError(400, 'Send only one of locationId and customLocationName');
  }
  if ((locationId === null && customLocationName === undefined) || (customLocationName === null && locationId === undefined)) {
    mockError(400, 'To remove the location, send both locationId and customLocationName as null');
  }
  assertCustomName(customLocationName);
  assertRating(body.rating);
  if (body.visitedOn !== undefined && !isDateWithin(body.visitedOn, trip.startDate, trip.endDate)) {
    mockError(400, "visitedOn must be within the trip's dates");
  }
  if (body.caption && textLength(body.caption) > 2200) {
    mockError(400, 'caption must be at most 2200 characters');
  }
  if (body.media && (body.media.length < 1 || body.media.length > 30)) {
    mockError(400, 'media must contain 1 to 30 items');
  }

  const locationChanged = locationId !== undefined || customLocationName !== undefined;
  const nextLocation = locationId ? resolvedLocations.get(locationId) : undefined;
  if (locationId && !nextLocation) mockError(400, 'Location not found');
  if (nextLocation && nextLocation.id !== post.location?.id) assertPinUnused(nextLocation);
  const hasPlace = locationChanged ? nextLocation != null : post.location != null;
  if (body.rating != null && !hasPlace) {
    mockCantRate(locationChanged ? customLocationName : post.customLocationName);
  }

  const oldLocation = post.location;
  if (body.visitedOn !== undefined) post.visitedOn = body.visitedOn;
  if (body.caption !== undefined) post.caption = body.caption?.trim() || null;
  if (locationChanged) {
    post.location = nextLocation ?? null;
    post.customLocationName = customLocationName?.trim() ?? null;
  }
  if (body.rating !== undefined) post.rating = body.rating;
  if (!post.location) post.rating = null;
  if (body.media) {
    post.media = body.media.map((item, i) => ({
      id: mockId('media'),
      mediaType: item.mediaType,
      url: `https://picsum.photos/id/${MOCK_UPLOAD_PHOTO_IDS[i % MOCK_UPLOAD_PHOTO_IDS.length]}/900/1200`,
      width: item.width ?? null,
      height: item.height ?? null,
      durationMs: item.durationMs ?? null,
    }));
  }
  post.updatedAt = new Date().toISOString();

  if (oldLocation?.provider === 'custom' && oldLocation.id !== post.location?.id) {
    resolvedLocations.delete(oldLocation.id);
  }
  refreshDerived(trip);
  return { ...post };
}

export async function mockDeletePost(id: string): Promise<void> {
  await mockDelay();
  const post = findOwnPost(id);
  posts.splice(posts.indexOf(post), 1);
  // A dropped pin is only ever on one post, so it goes with it, like the API
  if (post.location?.provider === 'custom') resolvedLocations.delete(post.location.id);
  const trip = trips.find((t) => t.id === post.tripId);
  if (trip) refreshDerived(trip);
}

// Places the mock search knows about, with what GET /api/places/details
// would return. Fields left out are null; no featureType means a point of interest.
type MockPlace = Pick<ProviderPlace, 'kind' | 'placeId' | 'name' | 'latitude' | 'longitude'> &
  Partial<Pick<ProviderPlace, 'address' | 'city' | 'region' | 'countryCode' | 'area' | 'category'>> & {
    description: string | null;
    featureType?: PlaceFeatureType;
  };

const mockPlaces: MockPlace[] = [
  { kind: 'place', placeId: 'mock.pena-palace', name: 'Pena Palace', description: 'Sintra, Lisbon, Portugal', latitude: 38.787586, longitude: -9.390616, city: 'Sintra', region: 'Lisbon', countryCode: 'PT' },
  { kind: 'place', placeId: 'mock.quinta-regaleira', name: 'Quinta da Regaleira', description: 'Sintra, Lisbon, Portugal', latitude: 38.796167, longitude: -9.395966, city: 'Sintra', region: 'Lisbon', countryCode: 'PT' },
  { kind: 'place', placeId: 'mock.sintra', name: 'Sintra', description: 'Lisbon, Portugal', featureType: 'place', latitude: 38.802951, longitude: -9.381692, city: 'Sintra', region: 'Lisbon', countryCode: 'PT' },
  { kind: 'place', placeId: 'mock.belem', name: 'Pastéis de Belém', description: 'R. de Belém 84-92, Lisbon, Portugal', latitude: 38.697464, longitude: -9.203213, area: 'Belém', city: 'Lisbon', region: 'Lisbon', countryCode: 'PT' },
  { kind: 'place', placeId: 'mock.belem-tower', name: 'Belém Tower', description: 'Lisbon, Portugal', latitude: 38.691584, longitude: -9.215977, city: 'Lisbon', region: 'Lisbon', countryCode: 'PT' },
  { kind: 'place', placeId: 'mock.lisbon', name: 'Lisbon', description: 'Portugal', featureType: 'place', latitude: 38.722252, longitude: -9.139337, city: 'Lisbon', region: 'Lisbon', countryCode: 'PT' },
  { kind: 'place', placeId: 'mock.praia-rainha', name: 'Praia da Rainha', description: 'Cascais, Lisbon, Portugal', latitude: 38.696392, longitude: -9.420598, city: 'Cascais', region: 'Lisbon', countryCode: 'PT' },
  { kind: 'place', placeId: 'mock.cascais', name: 'Cascais', description: 'Lisbon, Portugal', featureType: 'place', latitude: 38.697055, longitude: -9.42149, city: 'Cascais', region: 'Lisbon', countryCode: 'PT' },
  { kind: 'place', placeId: 'mock.boca-inferno', name: 'Boca do Inferno', description: 'Cascais, Lisbon, Portugal', latitude: 38.69136, longitude: -9.430774, city: 'Cascais', region: 'Lisbon', countryCode: 'PT' },
];

// Cities, regions and countries for New trip's place search (#163)
const mockAreas: MockPlace[] = [
  { kind: 'place', placeId: 'mock.lisbon', name: 'Lisbon', description: 'Portugal', featureType: 'place', latitude: 38.722252, longitude: -9.139337, region: 'Lisbon', countryCode: 'PT' },
  { kind: 'place', placeId: 'mock.lisbon-district', name: 'Lisbon District', description: 'Portugal', featureType: 'region', latitude: 38.9, longitude: -9.15, countryCode: 'PT' },
  { kind: 'place', placeId: 'mock.porto', name: 'Porto', description: 'Portugal', featureType: 'place', latitude: 41.14961, longitude: -8.61099, region: 'Porto', countryCode: 'PT' },
  { kind: 'place', placeId: 'mock.portugal', name: 'Portugal', description: null, featureType: 'country', latitude: 39.5, longitude: -8, countryCode: 'PT' },
  { kind: 'place', placeId: 'mock.tokyo', name: 'Tokyo', description: 'Japan', featureType: 'place', latitude: 35.6764, longitude: 139.65, region: 'Tokyo', countryCode: 'JP' },
  { kind: 'place', placeId: 'mock.kyoto', name: 'Kyoto', description: 'Japan', featureType: 'place', latitude: 35.0116, longitude: 135.7681, region: 'Kyoto', countryCode: 'JP' },
];

const toProviderPlace = (place: MockPlace): ProviderPlace => ({
  kind: 'place',
  placeId: place.placeId,
  name: place.name,
  latitude: place.latitude,
  longitude: place.longitude,
  address: place.address ?? null,
  city: place.city ?? null,
  region: place.region ?? null,
  countryCode: place.countryCode ?? null,
  area: place.area ?? null,
  category: place.category ?? null,
});

const AREA_TYPES: readonly PlaceFeatureType[] = ['country', 'region', 'district', 'place'];

// An area search finds cities, regions and countries; a poi search finds the rest
export async function mockSearchPlaces(query: string, scope: PlaceSearchScope = 'poi'): Promise<PlaceSuggestion[]> {
  await mockDelay(250);
  const needle = query.trim().toLowerCase();
  const seen = new Set<string>();
  return [...mockAreas, ...mockPlaces]
    .filter((place) => (scope === 'area') === AREA_TYPES.includes(place.featureType ?? 'poi'))
    .filter((place) => `${place.name} ${place.description ?? ''}`.toLowerCase().includes(needle))
    .filter((place) => {
      if (seen.has(place.placeId)) return false;
      seen.add(place.placeId);
      return true;
    })
    .map((place) => ({
      placeId: place.placeId,
      name: place.name,
      description: place.description,
      featureType: place.featureType ?? 'poi',
      latitude: place.latitude,
      longitude: place.longitude,
      category: place.category ?? null,
    }));
}

export async function mockPlaceDetails(placeId: string): Promise<ProviderPlace> {
  await mockDelay(150);
  const place = [...mockAreas, ...mockPlaces].find((p) => p.placeId === placeId);
  if (!place) mockError(404, 'Place not found');
  return toProviderPlace(place);
}

// Keyed by id. A place from search is looked up by providerPlaceId, so resolving
// the same place twice reuses the row; a pin is always a new row.
const resolvedLocations = new Map<string, LocationResponse>();

/** A place picked in mock place search, for other features' mocks (buckets, saved places) */
export function mockResolvedLocation(id: string): LocationResponse | undefined {
  return resolvedLocations.get(id);
}

// Like the API: a pin goes on one post or story
function assertPinUnused(location: LocationResponse) {
  if (location.provider !== 'custom') return;
  const used = posts.some((p) => p.location?.id === location.id) || stories.some((s) => s.location?.id === location.id);
  if (used) mockError(400, 'This pin is already on another post or story. Drop a new one.');
}

// A destination like "Lisbon, Portugal" matches the mock place named in it
export async function mockGeocodePlace(text: string): Promise<GeocodeResponse['point']> {
  await mockDelay(150);
  const needle = text.toLowerCase();
  const place = [...mockPlaces, ...mockAreas].find((p) => needle.includes(p.name.toLowerCase()));
  return place
    ? {
        latitude: place.latitude,
        longitude: place.longitude,
        featureType: place.featureType ?? 'poi',
        countryCode: place.countryCode ?? null,
      }
    : null;
}

export async function mockResolveLocation(body: ResolveLocationRequest): Promise<ResolveLocationResponse> {
  await mockDelay();
  if (body.kind === 'place') return { kind: 'place', location: mockResolvePlace(body.placeId, body.category) };
  const name = body.name.trim();
  if (body.kind === 'custom') {
    if (!name || textLength(name) > 100) mockError(400, 'name must be 1 to 100 characters');
    return { kind: 'custom', name };
  }
  if (body.kind === 'pin') {
    if (!name || textLength(name) > 100) mockError(400, 'name must be 1 to 100 characters');
    const pin: LocationResponse = {
      id: mockId('loc'),
      provider: 'custom',
      providerPlaceId: mockId('pin'),
      name,
      address: null,
      latitude: body.latitude,
      longitude: body.longitude,
      city: null,
      region: null,
      countryCode: null,
      area: null,
      category: body.category ?? null,
      rating: null,
    };
    resolvedLocations.set(pin.id, pin);
    return { kind: 'pin', location: pin };
  }
  mockError(400, 'kind must be place, custom or pin');
}

// Like the API: the name and point come from the place's details, and the
// same place resolves to the same row
function mockResolvePlace(placeId: string, category?: LocationCategory | null): LocationResponse {
  const fixture = mockLocations.find((place) => place.providerPlaceId === placeId);
  if (fixture) {
    const location = { ...fixture };
    resolvedLocations.set(location.id, location);
    return location;
  }
  const existing = [...resolvedLocations.values()].find((l) => l.providerPlaceId === placeId);
  if (existing) return existing;
  const place = [...mockAreas, ...mockPlaces].find((p) => p.placeId === placeId);
  if (!place) mockError(404, 'Place not found');
  const location: LocationResponse = {
    id: mockId('loc'),
    provider: 'geoapify',
    providerPlaceId: placeId,
    name: place.name,
    address: place.address ?? null,
    latitude: place.latitude,
    longitude: place.longitude,
    city: place.city ?? null,
    region: place.region ?? null,
    countryCode: place.countryCode ?? null,
    area: place.area ?? null,
    category: category ?? place.category ?? null,
    rating: null,
  };
  resolvedLocations.set(location.id, location);
  return location;
}

export async function mockCreateStory(body: CreateStoryRequest): Promise<StoryResponse> {
  await mockDelay();
  seed();
  const today = body.date ?? todayLocalIso();
  const storyDate = body.storyDate ?? today;
  const trip = trips.find((t) => t.id === body.tripId);
  if (!body.tripId && storyDate !== today) {
    mockError(400, 'Without a trip, storyDate has to be today');
  }
  if (trip && !isDateWithin(storyDate, trip.startDate, trip.endDate)) {
    mockError(400, "storyDate must be within the trip's dates");
  }
  const storyLocation = body.locationId ? resolvedLocations.get(body.locationId) : undefined;
  if (storyLocation) assertPinUnused(storyLocation);
  const createdAt = new Date();
  const story: StoryResponse = {
    id: mockId('story'),
    owner: me,
    tripId: body.tripId ?? null,
    trip: trip ? { id: trip.id, title: trip.title } : null,
    text: body.text || null,
    location: storyLocation ?? null,
    customLocationName: body.customLocationName ?? null,
    // The mock upload has no real object behind the key, so show a stand-in photo
    imageUrl: `https://picsum.photos/id/${MOCK_UPLOAD_PHOTO_IDS[nextId % MOCK_UPLOAD_PHOTO_IDS.length]}/900/1600`,
    keepOnTrip: Boolean(body.tripId),
    storyDate,
    expiresAt: new Date(createdAt.getTime() + STORY_LIFETIME_MS).toISOString(),
    createdAt: createdAt.toISOString(),
  };
  stories.push(story);
  return story;
}

import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Post, PostSave, Prisma, Trip } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { formatDateOnly, parseDateOnly } from '../common/dates';
import {
  PaginationQueryDto,
  buildPage,
  keyset,
  pageLimit,
} from '../common/pagination';
import { toUserSummary, userSummarySelect } from '../common/user-summary';
import { TRIP_POSTS, TripsService } from '../trips/trips.service';
import {
  canViewTrip,
  isPublishedOrOwnTrip,
  publishedOrOwnTripWhere,
  viewerMembership,
  visibleTripWhere,
} from '../trips/trip-rules';
import { lockTripForShare } from '../trips/trip-locks';
import { toLocation } from '../locations/locations.service';
import { refreshLocationRatings } from '../locations/location-ratings';
import { assertCanAttachLocation } from '../locations/custom-locations';
import { CreatePostDto } from './dto/create-post.dto';
import { MediaItemDto } from './dto/media-item.dto';
import { UpdatePostDto } from './dto/update-post.dto';
import type {
  PaginatedResponse,
  PostResponse,
  UserSummary,
} from 'shared-types';

// `viewerId` is who's reading, for likedByMe, savedByMe and whether they're
// on the trip. Each of those relations has at most one row for them (it's the
// primary key).
function postInclude(viewerId: string) {
  return {
    trip: {
      select: {
        ownerId: true,
        status: true,
        startDate: true,
        endDate: true,
        owner: { select: userSummarySelect },
        members: viewerMembership(viewerId),
      },
    },
    location: true,
    media: { orderBy: { position: 'asc' } },
    _count: { select: { likes: true, saves: true, comments: true } },
    likes: { where: { userId: viewerId }, select: { userId: true } },
    saves: { where: { userId: viewerId }, select: { userId: true } },
  } satisfies Prisma.PostInclude;
}

type PostWithDetails = Prisma.PostGetPayload<{
  include: ReturnType<typeof postInclude>;
}>;

// One user's saved posts, most recently saved first
const SAVED_POSTS = keyset<
  PostSave,
  Prisma.PostSaveWhereInput,
  Prisma.PostSaveOrderByWithRelationInput
>([
  { field: 'createdAt', direction: 'desc', type: 'date' },
  { field: 'postId', direction: 'desc', type: 'uuid' },
]);

// One user's posts on their profile: newest visit first, then newest added
const USER_POSTS = keyset<
  Post,
  Prisma.PostWhereInput,
  Prisma.PostOrderByWithRelationInput
>([
  { field: 'visitedOn', direction: 'desc', type: 'date' },
  { field: 'createdAt', direction: 'desc', type: 'date' },
  { field: 'id', direction: 'desc', type: 'uuid' },
]);

// A place's posts on its location page (MAP-2), newest first
const LOCATION_POSTS = keyset<
  Post,
  Prisma.PostWhereInput,
  Prisma.PostOrderByWithRelationInput
>([
  { field: 'createdAt', direction: 'desc', type: 'date' },
  { field: 'id', direction: 'desc', type: 'uuid' },
]);

// A rating is for the post's place, so it needs a locationId. A dropped pin is
// a locations row, so a post there can be rated. A custom name or no location
// has no place to rate.
function cantRate(customLocationName: string | null | undefined) {
  return new BadRequestException(
    customLocationName != null
      ? "A post with only a custom location name can't be rated. Pick a place or drop a pin."
      : "A post with no location can't be rated. Pick a place or drop a pin.",
  );
}

@Injectable()
export class PostsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly tripsService: TripsService,
  ) {}

  async create(userId: string, dto: CreatePostDto): Promise<PostResponse> {
    await this.tripsService.getOwnedTrip(userId, dto.tripId);

    // The location is optional (#143 POST-4), but it's one kind or the other
    if (dto.locationId != null && dto.customLocationName != null) {
      throw new BadRequestException(
        'Send at most one of locationId and customLocationName',
      );
    }
    if (dto.rating != null && dto.locationId == null) {
      throw cantRate(dto.customLocationName);
    }

    assertMediaDurations(dto.media);
    await this.assertMediaKeys(userId, dto.media);

    const post = await this.withMediaKeyCheck(() =>
      this.prisma.$transaction(async (tx) => {
        // Locked so the trip's dates can't change, and the trip can't be
        // deleted, while the post goes in
        const trip = await this.lockedTrip(tx, dto.tripId);
        const visitedOn = parseDateOnly(dto.visitedOn);
        assertWithinTrip(trip, visitedOn);
        // In the transaction, so a pin can't go on two posts at once
        if (dto.locationId) {
          await assertCanAttachLocation(tx, userId, dto.locationId);
        }

        const created = await tx.post.create({
          data: {
            tripId: trip.id,
            visitedOn,
            caption: dto.caption || null,
            locationId: dto.locationId ?? null,
            customLocationName: dto.customLocationName ?? null,
            rating: dto.rating ?? null,
            media: { create: toMediaRows(dto.media) },
          },
          include: postInclude(userId),
        });

        // Only a rating in a published trip counts toward the place. The
        // trip's share lock means it can't be published mid-transaction.
        if (!countsTowardPlace(trip, dto.rating)) return created;
        await refreshLocationRatings(tx, [dto.locationId]);
        // Read after the refresh, so the place's rating includes this post
        return tx.post.findUniqueOrThrow({
          where: { id: created.id },
          include: postInclude(userId),
        });
      }),
    );

    return this.toResponse(userId, post);
  }

  async findOne(viewerId: string, id: string): Promise<PostResponse> {
    const post = await this.prisma.post.findUnique({
      where: { id },
      include: postInclude(viewerId),
    });

    if (!post || !canViewTrip(viewerId, post.trip)) {
      throw new NotFoundException('Post not found');
    }

    return this.toResponse(viewerId, post);
  }

  // Several posts in one query, keyed by id, for callers that already have
  // the ids (search). Search never shows posts in someone else's draft, even
  // one the viewer is on, so this is published-or-own. Posts the viewer can't
  // see, or that no longer exist, are left out rather than thrown.
  async findManyForViewer(
    viewerId: string,
    ids: string[],
  ): Promise<Map<string, PostResponse>> {
    const posts = await this.prisma.post.findMany({
      where: { id: { in: ids } },
      include: postInclude(viewerId),
    });
    const visible = posts.filter((post) =>
      isPublishedOrOwnTrip(viewerId, post.trip),
    );
    const items = await Promise.all(
      visible.map((p) => this.toResponse(viewerId, p)),
    );
    return new Map(items.map((item) => [item.id, item]));
  }

  async update(
    userId: string,
    id: string,
    dto: UpdatePostDto,
  ): Promise<PostResponse> {
    const post = await this.getOwnedPost(userId, id);

    const { locationId, customLocationName } = dto;
    if (locationId != null && customLocationName != null) {
      throw new BadRequestException(
        'Send only one of locationId and customLocationName',
      );
    }
    // Removing the location takes both as null, so a lone null can't wipe
    // the other kind of location by accident
    if (
      (locationId === null && customLocationName === undefined) ||
      (customLocationName === null && locationId === undefined)
    ) {
      throw new BadRequestException(
        'To remove the location, send both locationId and customLocationName as null',
      );
    }
    const locationChanged =
      locationId !== undefined || customLocationName !== undefined;
    if (dto.rating != null && locationChanged && locationId == null) {
      throw cantRate(customLocationName);
    }
    if (dto.media) {
      assertMediaDurations(dto.media);
      await this.assertMediaKeys(userId, dto.media, id);
    }

    const media = dto.media;
    const { updated, removedKeys } = await this.withMediaKeyCheck(() =>
      this.prisma.$transaction(async (tx) => {
        const trip = await this.lockedTrip(tx, post.tripId);
        if (dto.visitedOn) {
          assertWithinTrip(trip, parseDateOnly(dto.visitedOn));
        }

        // Locked so two edits to the same post run one at a time, and the
        // removed keys and the old location and rating are worked out from
        // what's actually there
        const current = await this.lockPost(tx, id);
        // This post can keep its own pin
        if (locationId) {
          await assertCanAttachLocation(tx, userId, locationId, {
            postId: id,
          });
        }

        // A custom name, or no location, leaves no locations row
        const nextLocationId = locationChanged
          ? (locationId ?? null)
          : current.location_id;
        if (dto.rating != null && nextLocationId == null) {
          throw cantRate(current.custom_location_name);
        }
        // The rating was for the place, so switching to a custom name or no
        // location (neither can be rated) clears it
        const nextRating =
          nextLocationId == null
            ? null
            : dto.rating !== undefined
              ? dto.rating
              : current.rating;
        // The place totals can only change if the rating or location changed
        // and the post was or will be rated, in a published trip
        const refreshPlaces =
          (dto.rating !== undefined || locationChanged) &&
          (countsTowardPlace(trip, current.rating) ||
            countsTowardPlace(trip, nextRating));

        let removedKeys: string[] = [];
        if (media) {
          const newKeys = new Set(media.map((m) => m.s3Key));
          const current = await tx.postMedia.findMany({
            where: { postId: id },
            select: { s3Key: true },
          });
          removedKeys = current
            .map((m) => m.s3Key)
            .filter((key) => !newKeys.has(key));
          await tx.postMedia.deleteMany({ where: { postId: id } });
        }

        // Moving off a pin, or removing it, deletes it (the
        // delete_unused_custom_location trigger, in this transaction)
        const edited = await tx.post.update({
          where: { id },
          data: {
            visitedOn: dto.visitedOn ? parseDateOnly(dto.visitedOn) : undefined,
            caption:
              dto.caption === undefined ? undefined : dto.caption || null,
            // Either kind replaces the other, and both null removes it
            ...(locationChanged && {
              locationId: locationId ?? null,
              customLocationName: customLocationName ?? null,
            }),
            rating: nextRating,
            ...(media && { media: { create: toMediaRows(media) } }),
            // Prisma doesn't bump @updatedAt for a media-only change
            updatedAt: new Date(),
          },
          include: postInclude(userId),
        });

        if (!refreshPlaces) return { updated: edited, removedKeys };
        await refreshLocationRatings(tx, [current.location_id, nextLocationId]);
        // Read after the refresh, so the place's rating includes this edit
        const updated = await tx.post.findUniqueOrThrow({
          where: { id },
          include: postInclude(userId),
        });

        return { updated, removedKeys };
      }),
    );

    // Never throws: S3 failures are logged, and the edit still succeeds
    await this.storage.deleteObjects(removedKeys);

    return this.toResponse(userId, updated);
  }

  // Hard delete. Media rows cascade, and a pin on the post is deleted by the
  // delete_unused_custom_location trigger. The S3 objects are deleted after
  // the rows are gone.
  async remove(userId: string, id: string): Promise<void> {
    const post = await this.getOwnedPost(userId, id);

    const keys = await this.prisma.$transaction(async (tx) => {
      // Locked so publishing can't count this post while it's being deleted
      const trip = await this.lockedTrip(tx, post.tripId);
      // Locked so the location and rating read are the ones being deleted
      const current = await this.lockPost(tx, id);
      const media = await tx.postMedia.findMany({
        where: { postId: id },
        select: { s3Key: true },
      });
      await tx.post.deleteMany({ where: { id } });
      if (countsTowardPlace(trip, current.rating)) {
        await refreshLocationRatings(tx, [current.location_id]);
      }
      return media.map((m) => m.s3Key);
    });

    // Never throws: S3 failures are logged, and the delete still succeeds
    await this.storage.deleteObjects(keys);
  }

  // A trip's posts in trip order, for the trip page.
  async listForTrip(
    viewerId: string,
    tripId: string,
    query: PaginationQueryDto,
  ): Promise<PaginatedResponse<PostResponse>> {
    const trip = await this.prisma.trip.findUnique({
      where: { id: tripId },
      select: {
        ownerId: true,
        status: true,
        members: viewerMembership(viewerId),
      },
    });
    if (!trip || !canViewTrip(viewerId, trip)) {
      throw new NotFoundException('Trip not found');
    }

    const list = `posts:${tripId}`;
    const limit = pageLimit(query);
    const posts = await this.prisma.post.findMany({
      where: {
        tripId,
        ...TRIP_POSTS.after(TRIP_POSTS.decode(query.cursor, list)),
      },
      orderBy: TRIP_POSTS.orderBy,
      include: postInclude(viewerId),
      take: limit + 1,
    });

    const page = buildPage(posts, limit, (post) =>
      TRIP_POSTS.cursor(list, post),
    );
    return {
      items: await Promise.all(
        page.items.map((post) => this.toResponse(viewerId, post)),
      ),
      nextCursor: page.nextCursor,
    };
  }

  // The posts a feed card needs for several trips, in trip order and keyed by
  // trip id (#26 FEED-1; adapted from #59's listForTrips). Not every post: a
  // card shows one preview per day (mobile TripCard), titled by the day's
  // first post with a location and covered by the day's first image. So for
  // each day this keeps the first post with a location and the first with an
  // image, often the same post. The trip page pages through every post. If
  // TripCard's previews change, change this to match.
  //
  // What's bounded is the response: the posts built (media URLs signed) and
  // sent grow with a card's days, not its posts. The first query still reads
  // a small row for every post of the page's trips, which is fine at MVP
  // sizes. If trips grow to thousands of posts, pick the posts in SQL instead
  // (DISTINCT ON trip and day).
  //
  // Posts in trips the viewer can't see are left out, and a trip with no
  // visible posts isn't a key. Two queries for any number of trips.
  async listCardPostsForTrips(
    viewerId: string,
    tripIds: readonly string[],
  ): Promise<Map<string, PostResponse[]>> {
    const byTrip = new Map<string, PostResponse[]>();
    if (tripIds.length === 0) return byTrip;

    // Just enough of every post to pick the ones the previews use
    const candidates = await this.prisma.post.findMany({
      where: {
        tripId: { in: [...tripIds] },
        // Like the feed's trips (findManyForViewer): never someone else's
        // draft, even one the viewer collaborates on
        trip: publishedOrOwnTripWhere(viewerId),
      },
      orderBy: TRIP_POSTS.orderBy,
      select: {
        id: true,
        tripId: true,
        visitedOn: true,
        locationId: true,
        customLocationName: true,
        media: { where: { mediaType: 'image' }, take: 1, select: { id: true } },
      },
    });
    const ids = pickCardPosts(candidates);
    if (ids.length === 0) return byTrip;

    const posts = await this.prisma.post.findMany({
      where: { id: { in: ids } },
      orderBy: TRIP_POSTS.orderBy,
      include: postInclude(viewerId),
    });
    // A trip's posts all have its owner as author: sign each avatar once
    const authors = new Map<string, Promise<UserSummary>>();
    const authorOf = (post: PostWithDetails) => {
      let author = authors.get(post.trip.ownerId);
      if (!author) {
        author = toUserSummary(post.trip.owner, this.storage);
        authors.set(post.trip.ownerId, author);
      }
      return author;
    };
    const items = await Promise.all(
      posts.map(async (p) => this.toResponse(viewerId, p, await authorOf(p))),
    );

    for (const post of items) {
      const list = byTrip.get(post.tripId);
      if (list) list.push(post);
      else byTrip.set(post.tripId, [post]);
    }
    return byTrip;
  }

  // A user's posts for the Posts tab on their profile, newest first. Same
  // visibility as their trips list: posts in the trips they own that the
  // viewer can see, so drafts only for the user and that draft's
  // collaborators.
  async listForUser(
    viewerId: string,
    userId: string,
    query: PaginationQueryDto,
  ): Promise<PaginatedResponse<PostResponse>> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true },
    });
    if (!user) {
      throw new NotFoundException('User not found');
    }

    const list = `user-posts:${userId}`;
    const limit = pageLimit(query);
    const posts = await this.prisma.post.findMany({
      where: {
        trip: { ownerId: userId, ...visibleTripWhere(viewerId) },
        ...USER_POSTS.after(USER_POSTS.decode(query.cursor, list)),
      },
      orderBy: USER_POSTS.orderBy,
      include: postInclude(viewerId),
      take: limit + 1,
    });

    const page = buildPage(posts, limit, (post) =>
      USER_POSTS.cursor(list, post),
    );
    return {
      items: await Promise.all(
        page.items.map((post) => this.toResponse(viewerId, post)),
      ),
      nextCursor: page.nextCursor,
    };
  }

  // A place's posts for its location page (MAP-2), newest first. `tripWhere`
  // is the map's filter (map/map-filter.ts), and `list` names the place and
  // the filter, so a cursor can't be reused with different filters.
  async listForLocation(
    viewerId: string,
    locationId: string,
    tripWhere: Prisma.TripWhereInput,
    list: string,
    query: PaginationQueryDto,
  ): Promise<PaginatedResponse<PostResponse>> {
    const limit = pageLimit(query);
    const posts = await this.prisma.post.findMany({
      where: {
        locationId,
        trip: tripWhere,
        ...LOCATION_POSTS.after(LOCATION_POSTS.decode(query.cursor, list)),
      },
      orderBy: LOCATION_POSTS.orderBy,
      include: postInclude(viewerId),
      take: limit + 1,
    });

    const page = buildPage(posts, limit, (post) =>
      LOCATION_POSTS.cursor(list, post),
    );
    return {
      items: await Promise.all(
        page.items.map((post) => this.toResponse(viewerId, post)),
      ),
      nextCursor: page.nextCursor,
    };
  }

  // The posts in the Saved tab, most recently saved first. Only ever the
  // current user's own saves.
  async listSaved(
    userId: string,
    query: PaginationQueryDto,
  ): Promise<PaginatedResponse<PostResponse>> {
    const list = `saved-posts:${userId}`;
    const limit = pageLimit(query);
    const saves = await this.prisma.postSave.findMany({
      where: {
        userId,
        // Saves stay visible only while their trip is. Every saved post was
        // visible when saved, and publishing can't be undone, so this is a
        // guard.
        post: { trip: visibleTripWhere(userId) },
        ...SAVED_POSTS.after(SAVED_POSTS.decode(query.cursor, list)),
      },
      orderBy: SAVED_POSTS.orderBy,
      include: { post: { include: postInclude(userId) } },
      take: limit + 1,
    });

    const page = buildPage(saves, limit, (save) =>
      SAVED_POSTS.cursor(list, save),
    );
    return {
      items: await Promise.all(
        page.items.map((save) => this.toResponse(userId, save.post)),
      ),
      nextCursor: page.nextCursor,
    };
  }

  // Takes a share lock on the trip (see trip-locks.ts) and re-reads it, since
  // its dates may have changed since the ownership check.
  private async lockedTrip(tx: Prisma.TransactionClient, tripId: string) {
    await lockTripForShare(tx, tripId);
    const trip = await tx.trip.findUnique({ where: { id: tripId } });
    if (!trip) {
      throw new NotFoundException('Trip not found');
    }
    return trip;
  }

  // Locks the post row for an edit or delete and reads what the place totals
  // depend on. 404 if it was deleted since the ownership check.
  private async lockPost(tx: Prisma.TransactionClient, id: string) {
    const [row] = await tx.$queryRaw<
      {
        location_id: string | null;
        custom_location_name: string | null;
        rating: number | null;
      }[]
    >`SELECT location_id, custom_location_name, rating FROM posts WHERE id = ${id}::uuid FOR UPDATE`;
    if (!row) {
      throw new NotFoundException('Post not found');
    }
    return row;
  }

  // Same rules as trips: 404 if the viewer can't see the post's trip, 403 if
  // they can but don't own it (a collaborator, or anyone on a published
  // trip).
  private async getOwnedPost(userId: string, id: string) {
    const post = await this.prisma.post.findUnique({
      where: { id },
      include: postInclude(userId),
    });

    if (!post || !canViewTrip(userId, post.trip)) {
      throw new NotFoundException('Post not found');
    }
    if (post.trip.ownerId !== userId) {
      throw new ForbiddenException('Only the trip owner can do this');
    }

    return post;
  }

  // Keys come from the upload endpoint (#38), which puts every post upload
  // under users/{userId}/posts/. A key outside that prefix isn't this user's
  // upload. `postId` is the post being edited, whose own keys are allowed.
  private async assertMediaKeys(
    userId: string,
    media: MediaItemDto[],
    postId?: string,
  ) {
    const prefix = `users/${userId}/posts/`;
    const keys = media.map((m) => m.s3Key);

    for (const key of keys) {
      if (
        !key.startsWith(prefix) ||
        key.length === prefix.length ||
        key.includes('..')
      ) {
        throw new BadRequestException(`Invalid media key: ${key}`);
      }
    }

    if (new Set(keys).size !== keys.length) {
      throw new BadRequestException('Each media key can only be used once');
    }

    const inUse = await this.prisma.postMedia.findMany({
      where: {
        s3Key: { in: keys },
        ...(postId && { postId: { not: postId } }),
      },
      select: { s3Key: true },
    });
    if (inUse.length > 0) {
      throw new BadRequestException(
        `Media key already in use: ${inUse.map((m) => m.s3Key).join(', ')}`,
      );
    }
  }

  // Covers the race where two requests use the same key at once.
  private async withMediaKeyCheck<T>(write: () => Promise<T>): Promise<T> {
    try {
      return await write();
    } catch (e) {
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === 'P2002'
      ) {
        throw new BadRequestException('Media key already in use');
      }
      throw e;
    }
  }

  // `author` is the post's author already built, for callers that build many
  // posts by the same owner
  private async toResponse(
    viewerId: string,
    post: PostWithDetails,
    author?: UserSummary,
  ): Promise<PostResponse> {
    return {
      id: post.id,
      tripId: post.tripId,
      author: author ?? (await toUserSummary(post.trip.owner, this.storage)),
      caption: post.caption,
      visitedOn: formatDateOnly(post.visitedOn),
      location: post.location ? toLocation(post.location) : null,
      customLocationName: post.customLocationName,
      rating: post.rating,
      media: await Promise.all(
        post.media.map(async (m) => ({
          id: m.id,
          mediaType: m.mediaType,
          url: await this.storage.getReadUrl(m.s3Key),
          width: m.width,
          height: m.height,
          durationMs: m.durationMs,
        })),
      ),
      likeCount: post._count.likes,
      saveCount: post._count.saves,
      commentCount: post._count.comments,
      likedByMe: post.likes.length > 0,
      savedByMe: post.saves.length > 0,
      canInteract: isPublishedOrOwnTrip(viewerId, post.trip),
      createdAt: post.createdAt.toISOString(),
      updatedAt: post.updatedAt.toISOString(),
    };
  }
}

type CardPostCandidate = {
  id: string;
  tripId: string;
  visitedOn: Date;
  locationId: string | null;
  customLocationName: string | null;
  media: { id: string }[]; // at most one image
};

// The ids of the posts a feed card's day previews use (see
// listCardPostsForTrips). `posts` must be in trip order, so "first" means
// first in the day. A day with no location or image anywhere (only videos
// without a place, say) keeps its first post, so the day still has a preview.
// Exported for tests.
export function pickCardPosts(posts: readonly CardPostCandidate[]): string[] {
  const picked = new Set<string>();
  // Keyed by trip and day
  const firstOfDay = new Map<string, string>();
  const located = new Set<string>();
  const covered = new Set<string>();
  for (const post of posts) {
    const day = `${post.tripId}:${formatDateOnly(post.visitedOn)}`;
    if (!firstOfDay.has(day)) firstOfDay.set(day, post.id);
    if (
      !located.has(day) &&
      (post.locationId !== null || post.customLocationName !== null)
    ) {
      located.add(day);
      picked.add(post.id);
    }
    if (!covered.has(day) && post.media.length > 0) {
      covered.add(day);
      picked.add(post.id);
    }
  }
  for (const [day, id] of firstOfDay) {
    if (!located.has(day) && !covered.has(day)) picked.add(id);
  }
  return [...picked];
}

function assertWithinTrip(
  trip: Pick<Trip, 'startDate' | 'endDate'>,
  visitedOn: Date,
) {
  if (visitedOn < trip.startDate || visitedOn > trip.endDate) {
    throw new BadRequestException("visitedOn must be within the trip's dates");
  }
}

// Videos need a duration and images can't have one. Checked here rather than
// in the DTO since it depends on two fields.
function assertMediaDurations(media: MediaItemDto[]) {
  for (const item of media) {
    if (item.mediaType === 'video' && item.durationMs == null) {
      throw new BadRequestException('Videos need a durationMs');
    }
    if (item.mediaType === 'image' && item.durationMs != null) {
      throw new BadRequestException("Images can't have a durationMs");
    }
  }
}

// Whether a post with this rating, in this trip, counts toward its place's
// rating (see locations/location-ratings.ts)
function countsTowardPlace(
  trip: Pick<Trip, 'status'>,
  rating: number | null | undefined,
): boolean {
  return trip.status === 'published' && rating != null;
}

function toMediaRows(media: MediaItemDto[]) {
  return media.map((m, position) => ({
    s3Key: m.s3Key,
    mediaType: m.mediaType,
    position,
    width: m.width ?? null,
    height: m.height ?? null,
    durationMs: m.durationMs ?? null,
  }));
}

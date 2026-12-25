import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Post, Prisma, Trip, TripSave } from '../generated/prisma/client';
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
import { CreateTripDto } from './dto/create-trip.dto';
import { UpdateTripDto } from './dto/update-trip.dto';
import {
  activeTripWhere,
  canViewTrip,
  isPublishedOrOwnTrip,
  resolveToday,
  roleOnTrip,
  ownerBlocks,
  viewerMembership,
  visibleTripWhere,
} from './trip-rules';
import { lockTripForUpdate } from './trip-locks';
import {
  ratedLocationIds,
  refreshLocationRatings,
} from '../locations/location-ratings';
import { CUSTOM_PROVIDER } from '../locations/custom-locations';
import {
  locationSaveInclude,
  toLocation,
} from '../locations/locations.service';
import type {
  ActiveTripsResponse,
  PaginatedResponse,
  PlanningTripResponse,
  TripResponse,
} from 'shared-types';
import { notBlockedWith } from '../common/blocks';

// Trip order for posts: by date, then the order they were added.
export const TRIP_POSTS = keyset<
  Post,
  Prisma.PostWhereInput,
  Prisma.PostOrderByWithRelationInput
>([
  { field: 'visitedOn', direction: 'asc', type: 'date' },
  { field: 'createdAt', direction: 'asc', type: 'date' },
  { field: 'id', direction: 'asc', type: 'uuid' },
]);
export const POST_ORDER = TRIP_POSTS.orderBy;

// `viewerId` is who's reading, for savedByMe and myRole. They have at most one
// save row and one member row per trip (both are primary keys).
function tripInclude(viewerId: string) {
  return {
    owner: { select: { ...userSummarySelect, ...ownerBlocks(viewerId) } },
    _count: { select: { posts: true, saves: true } },
    location: { include: locationSaveInclude(viewerId) },
    // Trip photo: the one the owner picked (#163), else the first photo of the
    // first post
    coverMedia: { select: { s3Key: true } },
    posts: {
      orderBy: POST_ORDER,
      take: 1,
      select: {
        media: {
          where: { mediaType: 'image' },
          orderBy: { position: 'asc' },
          take: 1,
          select: { s3Key: true },
        },
      },
    },
    saves: { where: { userId: viewerId }, select: { userId: true } },
    members: viewerMembership(viewerId),
  } satisfies Prisma.TripInclude;
}

type TripWithDetails = Prisma.TripGetPayload<{
  include: ReturnType<typeof tripInclude>;
}>;

// A user's trips, and the Planning list, newest first
const USER_TRIPS = keyset<
  TripWithDetails,
  Prisma.TripWhereInput,
  Prisma.TripOrderByWithRelationInput
>([
  { field: 'startDate', direction: 'desc', type: 'date' },
  { field: 'id', direction: 'desc', type: 'uuid' },
]);

// One user's saved trips, most recently saved first
const SAVED_TRIPS = keyset<
  TripSave,
  Prisma.TripSaveWhereInput,
  Prisma.TripSaveOrderByWithRelationInput
>([
  { field: 'createdAt', direction: 'desc', type: 'date' },
  { field: 'tripId', direction: 'desc', type: 'uuid' },
]);

@Injectable()
export class TripsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  async create(ownerId: string, dto: CreateTripDto): Promise<TripResponse> {
    const startDate = parseDateOnly(dto.startDate);
    const endDate = parseDateOnly(dto.endDate);
    assertDateOrder(startDate, endDate);
    if (dto.locationId) {
      await assertTripPlace(this.prisma, dto.locationId);
    }

    const trip = await this.prisma.trip.create({
      data: {
        ownerId,
        title: dto.title,
        destination: dto.destination,
        locationId: dto.locationId || null,
        startDate,
        endDate,
      },
      include: tripInclude(ownerId),
    });

    return this.toResponse(ownerId, trip);
  }

  async findOne(viewerId: string, id: string): Promise<TripResponse> {
    const trip = await this.prisma.trip.findUnique({
      where: { id },
      include: tripInclude(viewerId),
    });

    if (!trip || !canViewTrip(viewerId, trip)) {
      throw new NotFoundException('Trip not found');
    }

    return this.toResponse(viewerId, trip);
  }

  // Several trips in one query, keyed by id, for callers that already have
  // the ids (search, and the feed's cards). Neither shows someone else's
  // draft, even one the viewer is on, so this is published-or-own. Trips the
  // viewer can't see, or that no longer exist, are left out rather than
  // thrown: the feed relies on this so a trip deleted mid-request doesn't fail
  // the whole page.
  async findManyForViewer(
    viewerId: string,
    ids: string[],
  ): Promise<Map<string, TripResponse>> {
    const trips = await this.prisma.trip.findMany({
      where: { id: { in: ids }, owner: notBlockedWith(viewerId) },
      include: tripInclude(viewerId),
    });
    const visible = trips.filter((trip) =>
      isPublishedOrOwnTrip(viewerId, trip),
    );
    const items = await this.toResponses(viewerId, visible);
    return new Map(items.map((item) => [item.id, item]));
  }

  // Loads a trip the user wants to change. A trip they can't see is a 404, so
  // drafts don't leak; one they can see but don't own, including one they're
  // a collaborator on, is a 403.
  async getOwnedTrip(userId: string, id: string): Promise<Trip> {
    const trip = await this.prisma.trip.findUnique({
      where: { id },
      include: {
        members: viewerMembership(userId),
        owner: { select: ownerBlocks(userId) },
      },
    });

    if (!trip || !canViewTrip(userId, trip)) {
      throw new NotFoundException('Trip not found');
    }
    if (trip.ownerId !== userId) {
      throw new ForbiddenException('Only the trip owner can do this');
    }

    return trip;
  }

  async update(
    userId: string,
    id: string,
    dto: UpdateTripDto,
  ): Promise<TripResponse> {
    await this.getOwnedTrip(userId, id);

    const updated = await this.prisma.$transaction(async (tx) => {
      // Locked so a post or story can't be added outside the new dates while
      // we check
      await lockTripForUpdate(tx, id);
      const trip = await tx.trip.findUnique({ where: { id } });
      if (!trip) {
        throw new NotFoundException('Trip not found');
      }

      const startDate = dto.startDate
        ? parseDateOnly(dto.startDate)
        : trip.startDate;
      const endDate = dto.endDate ? parseDateOnly(dto.endDate) : trip.endDate;
      assertDateOrder(startDate, endDate);

      if (dto.startDate || dto.endDate) {
        const postsOutside = await tx.post.count({
          where: {
            tripId: id,
            OR: [
              { visitedOn: { lt: startDate } },
              { visitedOn: { gt: endDate } },
            ],
          },
        });
        if (postsOutside > 0) {
          throw new BadRequestException(
            `The new dates would leave ${postsOutside} post(s) outside the trip`,
          );
        }

        // Kept stories show under their day too, so they have to stay inside
        // the trip the same as posts. Stories not kept are waiting for the
        // cleanup job and never show on the trip.
        const storiesOutside = await tx.story.count({
          where: {
            tripId: id,
            keepOnTrip: true,
            OR: [
              { storyDate: { lt: startDate } },
              { storyDate: { gt: endDate } },
            ],
          },
        });
        if (storiesOutside > 0) {
          throw new BadRequestException(
            `The new dates would leave ${storiesOutside} story(s) outside the trip`,
          );
        }
      }

      if (dto.locationId) {
        await assertTripPlace(tx, dto.locationId);
      }
      // Checked under the lock, so the photo's post can't be deleted or
      // moved off the trip in between
      if (dto.coverMediaId) {
        await assertTripPhoto(tx, id, dto.coverMediaId);
      }

      return tx.trip.update({
        where: { id },
        data: {
          title: dto.title,
          destination: dto.destination,
          // undefined leaves them as they are; null clears them
          locationId: dto.locationId,
          coverMediaId: dto.coverMediaId,
          startDate: dto.startDate ? startDate : undefined,
          endDate: dto.endDate ? endDate : undefined,
        },
        include: tripInclude(userId),
      });
    });

    return this.toResponse(userId, updated);
  }

  // Hard delete. Posts, media and stories rows cascade; their S3 objects are
  // deleted after the rows are gone.
  async remove(userId: string, id: string): Promise<void> {
    await this.getOwnedTrip(userId, id);

    const keys = await this.prisma.$transaction(async (tx) => {
      // Locked so no post or story is added between reading the keys and
      // deleting
      await lockTripForUpdate(tx, id);
      const [media, stories, locationIds] = await Promise.all([
        tx.postMedia.findMany({
          where: { post: { tripId: id } },
          select: { s3Key: true },
        }),
        tx.story.findMany({ where: { tripId: id }, select: { s3Key: true } }),
        ratedLocationIds(tx, { tripId: id }),
      ]);
      await tx.trip.deleteMany({ where: { id } });
      // The trip's ratings no longer count toward its places
      await refreshLocationRatings(tx, locationIds);
      return [...media, ...stories].map((m) => m.s3Key);
    });

    await this.storage.deleteObjects(keys);
  }

  // Publishing can't be undone. Publishing a published trip is a no-op.
  async publish(userId: string, id: string): Promise<TripResponse> {
    await this.getOwnedTrip(userId, id);

    const published = await this.prisma.$transaction(async (tx) => {
      // Locked so the last post can't be deleted while we publish, and two
      // publishes at once don't both set publishedAt
      await lockTripForUpdate(tx, id);
      const trip = await tx.trip.findUnique({
        where: { id },
        include: tripInclude(userId),
      });
      if (!trip) {
        throw new NotFoundException('Trip not found');
      }
      if (trip.status === 'published') {
        return trip;
      }

      if (trip._count.posts === 0) {
        throw new BadRequestException(
          'A trip needs at least one post before it can be published',
        );
      }

      const updated = await tx.trip.update({
        where: { id },
        data: { status: 'published', publishedAt: new Date() },
        include: tripInclude(userId),
      });
      // The trip's ratings start counting toward its places
      await refreshLocationRatings(
        tx,
        await ratedLocationIds(tx, { tripId: id }),
      );
      return updated;
    });

    return this.toResponse(userId, published);
  }

  // A user's trips for their profile, newest first: the trips they own, not
  // the ones they joined. Drafts are included for whoever can see them: the
  // user, and the collaborators on each one.
  async listForUser(
    viewerId: string,
    userId: string,
    query: PaginationQueryDto,
  ): Promise<PaginatedResponse<TripResponse>> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true },
    });
    if (!user) {
      throw new NotFoundException('User not found');
    }

    const list = `trips:${userId}`;
    const limit = pageLimit(query);
    const trips = await this.prisma.trip.findMany({
      where: {
        ownerId: userId,
        AND: [
          visibleTripWhere(viewerId),
          USER_TRIPS.after(USER_TRIPS.decode(query.cursor, list)),
        ],
      },
      orderBy: USER_TRIPS.orderBy,
      include: tripInclude(viewerId),
      take: limit + 1,
    });

    const page = buildPage(trips, limit, (trip) =>
      USER_TRIPS.cursor(list, trip),
    );
    return {
      items: await this.toResponses(viewerId, page.items),
      nextCursor: page.nextCursor,
    };
  }

  // The Planning list: trips the user owns or joined, drafts and published,
  // newest start date first. Joined trips only show here, not on a profile.
  async listPlanning(
    userId: string,
    query: PaginationQueryDto,
  ): Promise<PaginatedResponse<PlanningTripResponse>> {
    const list = `planning:${userId}`;
    const limit = pageLimit(query);
    const trips = await this.prisma.trip.findMany({
      where: {
        AND: [
          { OR: [{ ownerId: userId }, { members: { some: { userId } } }] },
          USER_TRIPS.after(USER_TRIPS.decode(query.cursor, list)),
        ],
      },
      orderBy: USER_TRIPS.orderBy,
      include: {
        ...tripInclude(userId),
        _count: {
          select: {
            posts: true,
            saves: true,
            members: true,
            bucketItems: true,
          },
        },
      },
      take: limit + 1,
    });

    const page = buildPage(trips, limit, (trip) =>
      USER_TRIPS.cursor(list, trip),
    );
    return {
      items: (await this.toResponses(userId, page.items)).map((response, i) => {
        const trip = page.items[i];
        return {
          ...response,
          // Every trip in the list is one the user is on
          myRole: trip.ownerId === userId ? 'owner' : 'collaborator',
          // The owner isn't a trip_members row
          memberCount: trip._count.members + 1,
          bucketCount: trip._count.bucketItems,
        };
      }),
      nextCursor: page.nextCursor,
    };
  }

  // The trips with posts at a place, for its location page (MAP-2), newest
  // start date first. `tripWhere` is the map's filter (map/map-filter.ts),
  // and `list` names the place and the filter, so a cursor can't be reused
  // with different filters.
  async listForLocation(
    viewerId: string,
    locationId: string,
    tripWhere: Prisma.TripWhereInput,
    list: string,
    query: PaginationQueryDto,
  ): Promise<PaginatedResponse<TripResponse>> {
    const limit = pageLimit(query);
    const trips = await this.prisma.trip.findMany({
      where: {
        AND: [
          tripWhere,
          { posts: { some: { locationId } } },
          USER_TRIPS.after(USER_TRIPS.decode(query.cursor, list)),
        ],
      },
      orderBy: USER_TRIPS.orderBy,
      include: tripInclude(viewerId),
      take: limit + 1,
    });

    const page = buildPage(trips, limit, (trip) =>
      USER_TRIPS.cursor(list, trip),
    );
    return {
      items: await this.toResponses(viewerId, page.items),
      nextCursor: page.nextCursor,
    };
  }

  // The trips in the Saved tab, most recently saved first. Only ever the
  // current user's own saves.
  async listSaved(
    userId: string,
    query: PaginationQueryDto,
  ): Promise<PaginatedResponse<TripResponse>> {
    const list = `saved-trips:${userId}`;
    const limit = pageLimit(query);
    const saves = await this.prisma.tripSave.findMany({
      where: {
        userId,
        // Saves stay visible only while their trip is. Every saved trip was
        // visible when saved, and publishing can't be undone, so this is a
        // guard.
        trip: visibleTripWhere(userId),
        ...SAVED_TRIPS.after(SAVED_TRIPS.decode(query.cursor, list)),
      },
      orderBy: SAVED_TRIPS.orderBy,
      include: { trip: { include: tripInclude(userId) } },
      take: limit + 1,
    });

    const page = buildPage(saves, limit, (save) =>
      SAVED_TRIPS.cursor(list, save),
    );
    return {
      items: await this.toResponses(
        userId,
        page.items.map((save) => save.trip),
      ),
      nextCursor: page.nextCursor,
    };
  }

  async listActive(
    ownerId: string,
    date?: string,
  ): Promise<ActiveTripsResponse> {
    const today = resolveToday(date);

    const trips = await this.prisma.trip.findMany({
      where: activeTripWhere(ownerId, today),
      orderBy: [{ startDate: 'desc' }, { createdAt: 'desc' }],
      include: tripInclude(ownerId),
    });

    return {
      items: await this.toResponses(ownerId, trips),
    };
  }

  // `viewerId` must be the id tripInclude was called with
  private async toResponse(
    viewerId: string,
    trip: TripWithDetails,
  ): Promise<TripResponse> {
    const [response] = await this.toResponses(viewerId, [trip]);
    return response;
  }

  // Several trips, with one query for all their place counts
  private async toResponses(
    viewerId: string,
    trips: TripWithDetails[],
  ): Promise<TripResponse[]> {
    const placeCounts = await this.placeCounts(trips.map((trip) => trip.id));
    return Promise.all(
      trips.map((trip) =>
        this.buildResponse(viewerId, trip, placeCounts.get(trip.id) ?? 0),
      ),
    );
  }

  // Each trip's "places": its posts with a location, each place counted once.
  // The same rule as the app's countPlaces (lib/post-location.ts), so a trip's
  // row and its page agree. A post has at most one of locationId and
  // customLocationName, so each group is one place.
  private async placeCounts(tripIds: string[]): Promise<Map<string, number>> {
    const counts = new Map<string, number>();
    if (tripIds.length === 0) return counts;
    const groups = await this.prisma.post.groupBy({
      by: ['tripId', 'locationId', 'customLocationName'],
      where: {
        tripId: { in: tripIds },
        OR: [
          { locationId: { not: null } },
          { customLocationName: { not: null } },
        ],
      },
    });
    for (const group of groups) {
      counts.set(group.tripId, (counts.get(group.tripId) ?? 0) + 1);
    }
    return counts;
  }

  private async buildResponse(
    viewerId: string,
    trip: TripWithDetails,
    placeCount: number,
  ): Promise<TripResponse> {
    const coverKey = trip.coverMedia?.s3Key ?? trip.posts[0]?.media[0]?.s3Key;

    return {
      id: trip.id,
      owner: await toUserSummary(trip.owner, this.storage),
      title: trip.title,
      destination: trip.destination,
      location: trip.location ? toLocation(trip.location) : null,
      startDate: formatDateOnly(trip.startDate),
      endDate: formatDateOnly(trip.endDate),
      status: trip.status,
      publishedAt: trip.publishedAt?.toISOString() ?? null,
      postCount: trip._count.posts,
      placeCount,
      coverImageUrl: coverKey ? await this.storage.getReadUrl(coverKey) : null,
      coverMediaId: trip.coverMediaId,
      saveCount: trip._count.saves,
      savedByMe: trip.saves.length > 0,
      myRole: roleOnTrip(viewerId, trip),
      createdAt: trip.createdAt.toISOString(),
      updatedAt: trip.updatedAt.toISOString(),
    };
  }
}

type Db = Pick<Prisma.TransactionClient, 'location' | 'postMedia'>;

// A trip's place is a shared place from search (a city, region or country). Never
// a dropped pin: pins belong to one post or story and are deleted with it.
async function assertTripPlace(db: Db, locationId: string) {
  const location = await db.location.findUnique({
    where: { id: locationId },
    select: { provider: true },
  });
  if (!location || location.provider === CUSTOM_PROVIDER) {
    throw new BadRequestException('locationId must be a place from search');
  }
}

// The trip photo must be a photo (not a video) on one of this trip's posts.
// Only the owner posts to their trip, so that's always their own photo.
async function assertTripPhoto(db: Db, tripId: string, mediaId: string) {
  const media = await db.postMedia.findUnique({
    where: { id: mediaId },
    select: { mediaType: true, post: { select: { tripId: true } } },
  });
  if (!media || media.post.tripId !== tripId || media.mediaType !== 'image') {
    throw new BadRequestException(
      "coverMediaId must be one of this trip's photos",
    );
  }
}

function assertDateOrder(startDate: Date, endDate: Date) {
  if (endDate < startDate) {
    throw new BadRequestException("endDate can't be before startDate");
  }
}

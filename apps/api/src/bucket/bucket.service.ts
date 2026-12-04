import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { toUserSummary, userSummarySelect } from '../common/user-summary';
import {
  buildPage,
  keyset,
  pageLimit,
  PaginationQueryDto,
} from '../common/pagination';
import { CUSTOM_PROVIDER } from '../locations/custom-locations';
import { toLocation } from '../locations/locations.service';
import { lockTripForUpdate } from '../trips/trip-locks';
import {
  MAX_BUCKET_PLACES,
  roleOnTrip,
  tripRole,
  viewerMembership,
} from '../trips/trip-rules';
import type {
  BucketItemResponse,
  PaginatedResponse,
  PlaceSavedInResponse,
} from 'shared-types';

const bucketItemInclude = {
  location: true,
  addedBy: { select: userSummarySelect },
} satisfies Prisma.TripBucketItemInclude;

type BucketItemRow = Prisma.TripBucketItemGetPayload<{
  include: typeof bucketItemInclude;
}>;

// The bucket, newest first
const BUCKET = keyset<
  BucketItemRow,
  Prisma.TripBucketItemWhereInput,
  Prisma.TripBucketItemOrderByWithRelationInput
>([
  { field: 'createdAt', direction: 'desc', type: 'date' },
  { field: 'id', direction: 'desc', type: 'uuid' },
]);

// The Planning list's order (TripsService.listPlanning)
const PLANNING_ORDER = [
  { startDate: 'desc' },
  { id: 'desc' },
] satisfies Prisma.TripOrderByWithRelationInput[];

// A trip's bucket: places its members want to go (#136 BUCKET-1, rules in
// #129 DOC-3, endpoints in docs/architecture/shared-trips.md). Members only,
// before and after publishing: anyone else gets 404, like the members list,
// so a bucket never leaks. Any member adds; you edit the note on places you
// added; you remove places you added, and the owner removes any.
@Injectable()
export class BucketService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  async list(
    viewerId: string,
    tripId: string,
    query: PaginationQueryDto,
  ): Promise<PaginatedResponse<BucketItemResponse>> {
    await this.assertMember(this.prisma, tripId, viewerId);
    const list = `bucket:${tripId}`;
    const limit = pageLimit(query);
    const rows = await this.prisma.tripBucketItem.findMany({
      where: { tripId, ...BUCKET.after(BUCKET.decode(query.cursor, list)) },
      orderBy: BUCKET.orderBy,
      include: bucketItemInclude,
      take: limit + 1,
    });
    const page = buildPage(rows, limit, (row) => BUCKET.cursor(list, row));
    return {
      items: await Promise.all(page.items.map((row) => this.toResponse(row))),
      nextCursor: page.nextCursor,
    };
  }

  /**
   * Adds a place, or returns the item already there for it (created: false).
   * The trip lock makes two adds at once wait for each other, so they can't
   * both pass the cap or both insert the same place.
   */
  async add(
    viewerId: string,
    tripId: string,
    locationId: string,
    note: string | null | undefined,
  ): Promise<{ item: BucketItemResponse; created: boolean }> {
    const { row, created } = await this.prisma.$transaction(async (tx) => {
      // Membership first, so nobody else can hold a lock on the trip. Then
      // again after locking, in case they left or the trip was deleted.
      await this.assertMember(tx, tripId, viewerId);
      await lockTripForUpdate(tx, tripId);
      await this.assertMember(tx, tripId, viewerId);
      await assertBucketablePlace(tx, locationId);

      const existing = await tx.tripBucketItem.findUnique({
        where: { tripId_locationId: { tripId, locationId } },
        include: bucketItemInclude,
      });
      if (existing) return { row: existing, created: false };

      const count = await tx.tripBucketItem.count({ where: { tripId } });
      if (count >= MAX_BUCKET_PLACES) {
        throw new ConflictException({
          message: `A bucket holds up to ${MAX_BUCKET_PLACES} places`,
          error: 'bucket_full',
        });
      }

      const row = await tx.tripBucketItem.create({
        data: { tripId, locationId, addedById: viewerId, note: note || null },
        include: bucketItemInclude,
      });
      return { row, created: true };
    });
    return { item: await this.toResponse(row), created };
  }

  // Only the person who added the place. null or "" clears the note.
  async updateNote(
    viewerId: string,
    itemId: string,
    note: string | null,
  ): Promise<BucketItemResponse> {
    const item = await this.findItemOnTrip(viewerId, itemId);
    if (!item) throw new NotFoundException('Bucket item not found');
    if (item.addedById !== viewerId) {
      throw new ForbiddenException('You can only edit places you added');
    }
    const row = await this.prisma.tripBucketItem.update({
      where: { id: itemId },
      data: { note: note || null },
      include: bucketItemInclude,
    });
    return this.toResponse(row);
  }

  // The person who added the place, or the trip's owner. Removing an item
  // that's already gone is a no-op.
  async remove(viewerId: string, itemId: string): Promise<void> {
    const exists = await this.prisma.tripBucketItem.findUnique({
      where: { id: itemId },
      select: { id: true },
    });
    if (!exists) return;

    const item = await this.findItemOnTrip(viewerId, itemId);
    if (!item) throw new NotFoundException('Bucket item not found');
    if (item.role !== 'owner' && item.addedById !== viewerId) {
      throw new ForbiddenException(
        'Only the owner can remove places others added',
      );
    }
    await this.prisma.tripBucketItem.deleteMany({ where: { id: itemId } });
  }

  /**
   * For the Save sheet (#139 PLACE-2): whether you saved the place, and every
   * trip on your Planning list with whether the place is in its bucket. The
   * list isn't paginated: it's every trip you own or joined.
   */
  async savedIn(
    viewerId: string,
    locationId: string,
  ): Promise<PlaceSavedInResponse> {
    const location = await this.prisma.location.findUnique({
      where: { id: locationId },
      select: {
        saves: { where: { userId: viewerId }, select: { userId: true } },
      },
    });
    if (!location) throw new NotFoundException('Location not found');

    const trips = await this.prisma.trip.findMany({
      where: {
        OR: [
          { ownerId: viewerId },
          { members: { some: { userId: viewerId } } },
        ],
      },
      orderBy: PLANNING_ORDER,
      select: {
        id: true,
        title: true,
        bucketItems: { where: { locationId }, select: { id: true } },
      },
    });
    return {
      savedByMe: location.saves.length > 0,
      trips: trips.map((trip) => ({
        id: trip.id,
        title: trip.title,
        inBucket: trip.bucketItems.length > 0,
      })),
    };
  }

  // An item, with the viewer's role on its trip. Null if there's no such
  // item or the viewer isn't on its trip (both are a 404).
  private async findItemOnTrip(viewerId: string, itemId: string) {
    const item = await this.prisma.tripBucketItem.findUnique({
      where: { id: itemId },
      select: {
        addedById: true,
        trip: {
          select: { ownerId: true, members: viewerMembership(viewerId) },
        },
      },
    });
    const role = item && roleOnTrip(viewerId, item.trip);
    return item && role ? { addedById: item.addedById, role } : null;
  }

  private async assertMember(
    prisma: Pick<Prisma.TransactionClient, 'trip'>,
    tripId: string,
    viewerId: string,
  ): Promise<void> {
    if (!(await tripRole(prisma, tripId, viewerId))) {
      throw new NotFoundException('Trip not found');
    }
  }

  private async toResponse(row: BucketItemRow): Promise<BucketItemResponse> {
    return {
      id: row.id,
      // It's in a bucket of a trip the viewer is on, so it counts as saved
      location: { ...toLocation(row.location), savedByMe: true },
      addedBy: await toUserSummary(row.addedBy, this.storage),
      note: row.note,
      createdAt: row.createdAt.toISOString(),
    };
  }
}

// Only real places go in a bucket. A dropped pin belongs to the one post or
// story that made it (#94 LOC-2).
async function assertBucketablePlace(
  tx: Prisma.TransactionClient,
  locationId: string,
): Promise<void> {
  const location = await tx.location.findUnique({
    where: { id: locationId },
    select: { provider: true },
  });
  if (!location) throw new NotFoundException('Location not found');
  if (location.provider === CUSTOM_PROVIDER) {
    throw new BadRequestException({
      message: "Dropped pins can't be added to a bucket",
      error: 'custom_location',
    });
  }
}

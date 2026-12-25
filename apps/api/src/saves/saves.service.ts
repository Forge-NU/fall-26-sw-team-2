import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PlaceSave, Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CUSTOM_PROVIDER } from '../locations/custom-locations';
import {
  TripAccess,
  assertCanEngage,
  ownerBlocks,
  viewerMembership,
} from '../trips/trip-rules';
import type {
  PaginatedResponse,
  PlaceSaveStatusResponse,
  SavedPlaceResponse,
  SaveStatusResponse,
} from 'shared-types';
import {
  buildPage,
  keyset,
  pageLimit,
  PaginationQueryDto,
} from '../common/pagination';
import { toLocation } from '../locations/locations.service';

const SAVED_PLACES = keyset<
  PlaceSave,
  Prisma.PlaceSaveWhereInput,
  Prisma.PlaceSaveOrderByWithRelationInput
>([
  { field: 'createdAt', direction: 'desc', type: 'date' },
  { field: 'locationId', direction: 'desc', type: 'uuid' },
]);

// Save/unsave operations are idempotent. Trip and post lists live in their
// services; the private saved-place list lives here.
@Injectable()
export class SavesService {
  constructor(private readonly prisma: PrismaService) {}

  async saveTrip(userId: string, tripId: string): Promise<SaveStatusResponse> {
    await this.assertCanView(userId, 'Trip', this.tripOf(userId, tripId));
    await insertIgnoringDuplicates('Trip', () =>
      this.prisma.tripSave.createMany({
        data: { userId, tripId },
        skipDuplicates: true,
      }),
    );
    return this.tripStatus(tripId, true);
  }

  async unsaveTrip(
    userId: string,
    tripId: string,
  ): Promise<SaveStatusResponse> {
    await this.assertCanView(userId, 'Trip', this.tripOf(userId, tripId));
    await this.prisma.tripSave.deleteMany({ where: { userId, tripId } });
    return this.tripStatus(tripId, false);
  }

  async savePost(userId: string, postId: string): Promise<SaveStatusResponse> {
    await this.assertCanView(userId, 'Post', this.postTripOf(userId, postId));
    await insertIgnoringDuplicates('Post', () =>
      this.prisma.postSave.createMany({
        data: { userId, postId },
        skipDuplicates: true,
      }),
    );
    return this.postStatus(postId, true);
  }

  async unsavePost(
    userId: string,
    postId: string,
  ): Promise<SaveStatusResponse> {
    await this.assertCanView(userId, 'Post', this.postTripOf(userId, postId));
    await this.prisma.postSave.deleteMany({ where: { userId, postId } });
    return this.postStatus(postId, false);
  }

  async savePlace(
    userId: string,
    locationId: string,
  ): Promise<PlaceSaveStatusResponse> {
    await this.assertSaveablePlace(locationId);
    try {
      // ON CONFLICT DO NOTHING, like trip and post saves
      await this.prisma.placeSave.createMany({
        data: { userId, locationId },
        skipDuplicates: true,
      });
    } catch (e) {
      // A foreign key error is a 404 only if the place was deleted after
      // validation; place_saves also references the user.
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === 'P2003' &&
        !(await this.prisma.location.findUnique({
          where: { id: locationId },
          select: { id: true },
        }))
      ) {
        throw new NotFoundException('Location not found');
      }
      throw e;
    }
    return { saved: true };
  }

  async unsavePlace(
    userId: string,
    locationId: string,
  ): Promise<PlaceSaveStatusResponse> {
    await this.assertSaveablePlace(locationId);
    await this.prisma.placeSave.deleteMany({ where: { userId, locationId } });
    return { saved: false };
  }

  async listSavedPlaces(
    userId: string,
    query: PaginationQueryDto,
  ): Promise<PaginatedResponse<SavedPlaceResponse>> {
    const list = `saved-places:${userId}`;
    const limit = pageLimit(query);
    const saves = await this.prisma.placeSave.findMany({
      where: {
        userId,
        location: { provider: { not: CUSTOM_PROVIDER } },
        ...SAVED_PLACES.after(SAVED_PLACES.decode(query.cursor, list)),
      },
      orderBy: SAVED_PLACES.orderBy,
      include: { location: true },
      take: limit + 1,
    });
    const page = buildPage(saves, limit, (save) =>
      SAVED_PLACES.cursor(list, save),
    );
    return {
      items: page.items.map((save) => ({
        // Every place on this list is in My Places
        location: { ...toLocation(save.location), savedByMe: true },
        savedAt: save.createdAt.toISOString(),
      })),
      nextCursor: page.nextCursor,
    };
  }

  private async assertSaveablePlace(id: string): Promise<void> {
    const location = await this.prisma.location.findUnique({
      where: { id },
      select: { provider: true },
    });
    if (!location) throw new NotFoundException('Location not found');
    if (location.provider === CUSTOM_PROVIDER)
      throw new BadRequestException({
        message: 'Only places from search can be saved',
        error: 'custom_location',
      });
  }

  private async tripStatus(tripId: string, saved: boolean) {
    const saveCount = await this.prisma.tripSave.count({ where: { tripId } });
    return { saved, saveCount };
  }

  private async postStatus(postId: string, saved: boolean) {
    const saveCount = await this.prisma.postSave.count({ where: { postId } });
    return { saved, saveCount };
  }

  private tripOf(viewerId: string, tripId: string) {
    return this.prisma.trip.findUnique({
      where: { id: tripId },
      select: tripAccessSelect(viewerId),
    });
  }

  // The trip a post is on, which decides who can see the post
  private async postTripOf(viewerId: string, postId: string) {
    const post = await this.prisma.post.findUnique({
      where: { id: postId },
      select: { trip: { select: tripAccessSelect(viewerId) } },
    });
    return post?.trip ?? null;
  }

  // Something you can't see is a 404, same as reading it. Saves on a draft
  // are closed even to its collaborators (403).
  private async assertCanView(
    viewerId: string,
    kind: 'Trip' | 'Post',
    tripLookup: Promise<TripAccess | null>,
  ) {
    assertCanEngage(viewerId, await tripLookup, kind);
  }
}

function tripAccessSelect(viewerId: string) {
  return {
    ownerId: true,
    status: true,
    members: viewerMembership(viewerId),
    owner: { select: ownerBlocks(viewerId) },
  } as const;
}

// createMany with skipDuplicates is ON CONFLICT DO NOTHING, so saving twice
// (or two requests at once) keeps one row. A foreign key error means the trip
// or post was deleted after the visibility check.
async function insertIgnoringDuplicates(
  kind: 'Trip' | 'Post',
  insert: () => Promise<unknown>,
) {
  try {
    await insert();
  } catch (e) {
    if (
      e instanceof Prisma.PrismaClientKnownRequestError &&
      e.code === 'P2003'
    ) {
      throw new NotFoundException(`${kind} not found`);
    }
    throw e;
  }
}

import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { toUserSummary, userSummarySelect } from '../common/user-summary';
import { tripRole } from './trip-rules';
import type { TripMembersResponse } from 'shared-types';

// Who's on a trip, and leaving or being removed (#133 COLLAB-2). Adding people
// is the invites flow (#134 COLLAB-3). Rules: docs/architecture/shared-trips.md.
@Injectable()
export class TripMembersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  // The owner first (joinedAt is when they created the trip), then
  // collaborators by when they joined. Members only: anyone else gets 404,
  // even on a published trip, so the list doesn't leak.
  async list(viewerId: string, tripId: string): Promise<TripMembersResponse> {
    const trip = await this.prisma.trip.findUnique({
      where: { id: tripId },
      select: {
        ownerId: true,
        createdAt: true,
        owner: { select: userSummarySelect },
        members: {
          orderBy: [{ joinedAt: 'asc' }, { userId: 'asc' }],
          select: { joinedAt: true, user: { select: userSummarySelect } },
        },
      },
    });
    const onTrip =
      trip &&
      (trip.ownerId === viewerId ||
        trip.members.some((m) => m.user.id === viewerId));
    if (!onTrip) {
      throw new NotFoundException('Trip not found');
    }

    const owner = {
      ...(await toUserSummary(trip.owner, this.storage)),
      role: 'owner' as const,
      joinedAt: trip.createdAt.toISOString(),
    };
    const collaborators = await Promise.all(
      trip.members.map(async (m) => ({
        ...(await toUserSummary(m.user, this.storage)),
        role: 'collaborator' as const,
        joinedAt: m.joinedAt.toISOString(),
      })),
    );
    return { items: [owner, ...collaborators] };
  }

  // The owner removes a collaborator, or a collaborator removes themselves to
  // leave. Removing someone who isn't on the trip is a no-op. Only their
  // trip_members row goes: the places they added stay in the bucket, and
  // they lose access on their next request.
  async remove(
    viewerId: string,
    tripId: string,
    userId: string,
  ): Promise<void> {
    const role = await tripRole(this.prisma, tripId, viewerId);
    if (!role) {
      throw new NotFoundException('Trip not found');
    }
    if (role === 'owner' && userId === viewerId) {
      throw new BadRequestException("The owner can't leave their own trip");
    }
    if (role === 'collaborator' && userId !== viewerId) {
      throw new ForbiddenException('Only the owner can remove collaborators');
    }

    await this.prisma.tripMember.deleteMany({ where: { tripId, userId } });
  }
}

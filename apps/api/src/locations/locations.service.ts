import { Injectable } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { Prisma } from '../generated/prisma/client';
import type { Location as LocationRow } from '../generated/prisma/client';
import type {
  LocationProvider,
  LocationResponse,
  ResolveLocationRequest,
  ResolveLocationResponse,
} from 'shared-types';
import { CUSTOM_PROVIDER } from './custom-locations';
import { toLocationRating } from './location-ratings';

const PROVIDER = 'mapbox';

@Injectable()
export class LocationsService {
  constructor(private readonly prisma: PrismaService) {}

  async resolve(
    userId: string,
    req: ResolveLocationRequest,
  ): Promise<ResolveLocationResponse> {
    if (req.kind === 'custom') {
      // Custom names are stored on the post, not as a locations row (DOC-1)
      return { kind: 'custom', name: req.name };
    }

    if (req.kind === 'pin') {
      // Always a new row: two people's "secret beach" aren't the same place,
      // and a pin belongs to the one post or story it goes on. Rows nobody
      // attaches are deleted by the cleanup job (custom-locations.ts).
      const row = await this.prisma.location.create({
        data: {
          provider: CUSTOM_PROVIDER,
          providerPlaceId: randomUUID(),
          name: req.name,
          latitude: req.latitude,
          longitude: req.longitude,
          category: req.category ?? null,
          createdBy: userId,
        },
      });
      // A new pin can't be saved by anyone yet
      return {
        kind: 'pin',
        location: { ...toLocation(row), savedByMe: false },
      };
    }

    const where = {
      provider_providerPlaceId: {
        provider: PROVIDER,
        providerPlaceId: req.mapboxId,
      },
    };

    let row: LocationRow & LocationSaveRelations;
    try {
      // update: {} makes the first write win; later resolves of the same
      // place get the existing row back unchanged.
      row = await this.prisma.location.upsert({
        where,
        create: {
          provider: PROVIDER,
          providerPlaceId: req.mapboxId,
          name: req.name,
          latitude: req.latitude,
          longitude: req.longitude,
          address: req.address,
          city: req.city,
          region: req.region,
          countryCode: req.countryCode,
          category: req.category ?? null,
        },
        update: {},
        include: locationSaveInclude(userId),
      });
    } catch (e) {
      // Two concurrent first resolves of the same place: the loser hits the
      // unique constraint, and the winner's row is the one to return.
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === 'P2002'
      ) {
        row = await this.prisma.location.findUniqueOrThrow({
          where,
          include: locationSaveInclude(userId),
        });
      } else {
        throw e;
      }
    }

    return { kind: 'mapbox', location: toLocation(row) };
  }
}

// The one LocationResponse shape, used by resolve, posts, stories, search and
// the map.
// created_by stays private.
// Filter both relations by the viewer before mapping. Prisma loads these for
// the whole result set, rather than issuing a save lookup for each location.
export function locationSaveInclude(viewerId: string) {
  return {
    saves: { where: { userId: viewerId }, select: { userId: true }, take: 1 },
    bucketItems: {
      where: {
        trip: {
          OR: [
            { ownerId: viewerId },
            { members: { some: { userId: viewerId } } },
          ],
        },
      },
      select: { id: true },
      take: 1,
    },
  } satisfies Prisma.LocationInclude;
}

// Either both save relations (from locationSaveInclude) or neither, so a query
// that loads only one is a type error rather than a silently missing savedByMe.
export type LocationSaveRelations = {
  saves: unknown[];
  bucketItems: unknown[];
};

export function toLocation(
  row: LocationRow &
    (LocationSaveRelations | { saves?: never; bucketItems?: never }),
): LocationResponse {
  return {
    id: row.id,
    provider: row.provider as LocationProvider,
    providerPlaceId: row.providerPlaceId,
    name: row.name,
    address: row.address,
    latitude: row.latitude.toNumber(),
    longitude: row.longitude.toNumber(),
    city: row.city,
    region: row.region,
    countryCode: row.countryCode,
    category: row.category,
    rating: toLocationRating(row),
    ...(row.saves && row.bucketItems
      ? {
          savedByMe:
            row.provider === PROVIDER &&
            (row.saves.length > 0 || row.bucketItems.length > 0),
        }
      : {}),
  };
}

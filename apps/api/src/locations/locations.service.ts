import { Injectable } from '@nestjs/common';
import { PlacesService } from '../places/places.service';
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
import { CUSTOM_PROVIDER, PLACE_PROVIDER } from './custom-locations';
import { toLocationRating } from './location-ratings';

@Injectable()
export class LocationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly places: PlacesService,
  ) {}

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

    return { kind: 'place', location: await this.resolvePlace(userId, req) };
  }

  // The app sends only the place's ID: name, point and address come from
  // Geoapify, so a client can't put made-up data on a shared row
  // (docs/architecture/locations.md). A place already on Yuji under that ID
  // is returned without calling Geoapify, unless it has no area yet (rows
  // from before #136 BUCKET-1), which is filled in once from Geoapify.
  private async resolvePlace(
    userId: string,
    req: Extract<ResolveLocationRequest, { kind: 'place' }>,
  ): Promise<LocationResponse> {
    const existing = await this.findPlace(userId, req.placeId);
    if (existing) {
      if (existing.area !== null) return toLocation(existing);
      // Best effort: if Geoapify fails, the place still resolves
      const area = await this.places
        .details(req.placeId)
        .then((place) => place.area)
        .catch(() => null);
      return toLocation(await this.fillArea(userId, existing, area));
    }

    // Autocomplete's place_id isn't the stable ID; details returns that one
    const place = await this.places.details(req.placeId);
    let row: LocationRow & LocationSaveRelations;
    try {
      // update: {} makes the first write win; later resolves of the same
      // place get the existing row back unchanged.
      row = await this.prisma.location.upsert({
        where: placeKey(place.placeId),
        create: {
          provider: PLACE_PROVIDER,
          providerPlaceId: place.placeId,
          name: place.name,
          latitude: place.latitude,
          longitude: place.longitude,
          address: place.address,
          city: place.city,
          region: place.region,
          countryCode: place.countryCode,
          area: place.area,
          category: req.category ?? place.category,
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
          where: placeKey(place.placeId),
          include: locationSaveInclude(userId),
        });
      } else {
        throw e;
      }
    }
    // The row was already there (update: {} kept it) but has no area yet
    return toLocation(await this.fillArea(userId, row, place.area));
  }

  // Sets a place's area if it has none. The only field that changes on an
  // existing row: everything else stays as the first resolve wrote it.
  private async fillArea(
    userId: string,
    row: LocationRow & LocationSaveRelations,
    area: string | null,
  ): Promise<LocationRow & LocationSaveRelations> {
    if (row.area !== null || area === null) return row;
    const { count } = await this.prisma.location.updateMany({
      where: { id: row.id, area: null },
      data: { area },
    });
    return count > 0 ? { ...row, area } : row;
  }

  private findPlace(userId: string, placeId: string) {
    return this.prisma.location.findUnique({
      where: placeKey(placeId),
      include: locationSaveInclude(userId),
    });
  }
}

const placeKey = (providerPlaceId: string) => ({
  provider_providerPlaceId: { provider: PLACE_PROVIDER, providerPlaceId },
});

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
    area: row.area,
    category: row.category,
    rating: toLocationRating(row),
    ...(row.saves && row.bucketItems
      ? {
          savedByMe:
            row.provider !== CUSTOM_PROVIDER &&
            (row.saves.length > 0 || row.bucketItems.length > 0),
        }
      : {}),
  };
}

import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { MAX_BUCKET_PLACES } from '../trips/trip-rules';
import { BucketService } from './bucket.service';

const tripId = '11111111-1111-4111-8111-111111111111';
const locationId = '22222222-2222-4222-8222-222222222222';
const itemId = '33333333-3333-4333-8333-333333333333';
const owner = 'user_owner';
const collab = 'user_collab';
const stranger = 'user_stranger';

const user = (id: string) => ({
  id,
  username: id,
  firstName: 'Test',
  lastName: 'User',
  avatarUrl: null,
});

const row = (addedById = collab, note: string | null = null) => ({
  id: itemId,
  tripId,
  locationId,
  addedById,
  note,
  createdAt: new Date('2026-12-01T10:00:00.000Z'),
  addedBy: user(addedById),
  location: {
    id: locationId,
    provider: 'geoapify',
    providerPlaceId: 'n1',
    name: 'Torre de Belém',
    address: null,
    latitude: new Prisma.Decimal('38.69'),
    longitude: new Prisma.Decimal('-9.21'),
    city: 'Lisbon',
    region: null,
    countryCode: 'PT',
    area: 'Belém',
    category: null,
    ratingCount: 0,
    ratingSum: 0,
    createdBy: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  },
});

describe('BucketService', () => {
  const prisma = {
    $transaction: jest.fn(),
    $queryRaw: jest.fn(),
    trip: { findUnique: jest.fn(), findMany: jest.fn() },
    location: { findUnique: jest.fn() },
    tripBucketItem: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      count: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      deleteMany: jest.fn(),
    },
  };
  const storage = { getReadUrl: jest.fn() };
  const service = new BucketService(
    prisma as unknown as PrismaService,
    storage as unknown as StorageService,
  );

  // The viewer's role on the trip, as tripRole reads it
  const onTrip = (viewer: 'owner' | 'collab' | 'stranger' | 'missing') => {
    prisma.trip.findUnique.mockResolvedValue(
      viewer === 'missing'
        ? null
        : {
            ownerId: owner,
            members: viewer === 'collab' ? [{ userId: collab }] : [],
          },
    );
  };

  beforeEach(() => {
    jest.resetAllMocks();
    prisma.$transaction.mockImplementation((fn: (tx: unknown) => unknown) =>
      fn(prisma),
    );
    prisma.location.findUnique.mockResolvedValue({ provider: 'geoapify' });
    prisma.tripBucketItem.findUnique.mockResolvedValue(null);
    prisma.tripBucketItem.count.mockResolvedValue(0);
  });

  describe('list', () => {
    it.each(['stranger', 'missing'] as const)(
      '404s for a %s trip',
      async (viewer) => {
        onTrip(viewer);
        await expect(service.list(stranger, tripId, {})).rejects.toThrow(
          NotFoundException,
        );
        expect(prisma.tripBucketItem.findMany).not.toHaveBeenCalled();
      },
    );

    it('returns items newest first, each counted as saved', async () => {
      onTrip('collab');
      prisma.tripBucketItem.findMany.mockResolvedValue([row()]);
      const page = await service.list(collab, tripId, {});
      expect(prisma.tripBucketItem.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { tripId },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: 21,
        }),
      );
      expect(page.items[0]).toMatchObject({
        id: itemId,
        location: { area: 'Belém', savedByMe: true },
        addedBy: { id: collab },
        createdAt: '2026-12-01T10:00:00.000Z',
      });
    });
  });

  describe('add', () => {
    it('locks the trip and adds the place, storing an empty note as null', async () => {
      onTrip('collab');
      prisma.tripBucketItem.create.mockResolvedValue(row());
      const result = await service.add(collab, tripId, locationId, '');
      expect(result.created).toBe(true);
      expect(prisma.$queryRaw).toHaveBeenCalled();
      expect(prisma.tripBucketItem.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: { tripId, locationId, addedById: collab, note: null },
        }),
      );
    });

    it('returns the existing item instead of adding a place twice', async () => {
      onTrip('owner');
      prisma.tripBucketItem.findUnique.mockResolvedValue(row(collab, 'Hi'));
      const result = await service.add(owner, tripId, locationId, 'Again');
      expect(result).toMatchObject({
        created: false,
        item: { addedBy: { id: collab }, note: 'Hi' },
      });
      expect(prisma.tripBucketItem.create).not.toHaveBeenCalled();
    });

    it('404s for someone not on the trip, before taking the lock', async () => {
      onTrip('stranger');
      await expect(
        service.add(stranger, tripId, locationId, null),
      ).rejects.toThrow(NotFoundException);
      expect(prisma.$queryRaw).not.toHaveBeenCalled();
    });

    it('404s for a missing location and 400s for a dropped pin', async () => {
      onTrip('owner');
      prisma.location.findUnique.mockResolvedValueOnce(null);
      await expect(
        service.add(owner, tripId, locationId, null),
      ).rejects.toThrow(NotFoundException);

      prisma.location.findUnique.mockResolvedValueOnce({ provider: 'custom' });
      await expect(
        service.add(owner, tripId, locationId, null),
      ).rejects.toMatchObject({
        constructor: BadRequestException,
        response: { error: 'custom_location' },
      });
      expect(prisma.tripBucketItem.create).not.toHaveBeenCalled();
    });

    it(`409s bucket_full at ${MAX_BUCKET_PLACES} places`, async () => {
      onTrip('owner');
      prisma.tripBucketItem.count.mockResolvedValue(MAX_BUCKET_PLACES);
      await expect(
        service.add(owner, tripId, locationId, null),
      ).rejects.toMatchObject({
        constructor: ConflictException,
        response: { error: 'bucket_full' },
      });
    });
  });

  // findItemOnTrip reads the item with its trip's owner and the viewer's
  // membership
  const itemOnTrip = (addedById: string, viewerIsMember: boolean) => ({
    addedById,
    trip: {
      ownerId: owner,
      members: viewerIsMember ? [{ userId: collab }] : [],
    },
  });

  describe('updateNote', () => {
    it('lets the person who added the place clear the note', async () => {
      prisma.tripBucketItem.findUnique.mockResolvedValue(
        itemOnTrip(collab, true),
      );
      prisma.tripBucketItem.update.mockResolvedValue(row());
      await service.updateNote(collab, itemId, '');
      expect(prisma.tripBucketItem.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: { note: null } }),
      );
    });

    it('403s for another member, the owner included', async () => {
      prisma.tripBucketItem.findUnique.mockResolvedValue(
        itemOnTrip(collab, false),
      );
      await expect(service.updateNote(owner, itemId, 'x')).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('404s for someone not on the trip and for a missing item', async () => {
      prisma.tripBucketItem.findUnique.mockResolvedValueOnce(
        itemOnTrip(collab, false),
      );
      await expect(service.updateNote(stranger, itemId, 'x')).rejects.toThrow(
        NotFoundException,
      );
      await expect(service.updateNote(collab, itemId, 'x')).rejects.toThrow(
        NotFoundException,
      );
      expect(prisma.tripBucketItem.update).not.toHaveBeenCalled();
    });
  });

  describe('remove', () => {
    const exists = (item: ReturnType<typeof itemOnTrip>) =>
      prisma.tripBucketItem.findUnique
        .mockResolvedValueOnce({ id: itemId })
        .mockResolvedValueOnce(item);

    it('is a no-op for an item that is already gone', async () => {
      await expect(service.remove(stranger, itemId)).resolves.toBeUndefined();
      expect(prisma.tripBucketItem.deleteMany).not.toHaveBeenCalled();
    });

    it("lets the owner remove anyone's place", async () => {
      exists(itemOnTrip(collab, false));
      await service.remove(owner, itemId);
      expect(prisma.tripBucketItem.deleteMany).toHaveBeenCalledWith({
        where: { id: itemId },
      });
    });

    it("403s a collaborator removing someone else's place", async () => {
      exists(itemOnTrip(owner, true));
      await expect(service.remove(collab, itemId)).rejects.toThrow(
        ForbiddenException,
      );
      expect(prisma.tripBucketItem.deleteMany).not.toHaveBeenCalled();
    });

    it('404s for someone not on the trip', async () => {
      exists(itemOnTrip(owner, false));
      await expect(service.remove(stranger, itemId)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('savedIn', () => {
    it('404s for a missing location', async () => {
      prisma.location.findUnique.mockResolvedValue(null);
      await expect(service.savedIn(collab, locationId)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('marks each Planning trip with whether the place is in its bucket', async () => {
      prisma.location.findUnique.mockResolvedValue({ saves: [] });
      prisma.trip.findMany.mockResolvedValue([
        { id: 'a', title: 'Lisbon', bucketItems: [{ id: itemId }] },
        { id: 'b', title: 'Porto', bucketItems: [] },
      ]);
      await expect(service.savedIn(collab, locationId)).resolves.toEqual({
        savedByMe: false,
        trips: [
          { id: 'a', title: 'Lisbon', inBucket: true },
          { id: 'b', title: 'Porto', inBucket: false },
        ],
      });
      expect(prisma.trip.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            OR: [
              { ownerId: collab },
              { members: { some: { userId: collab } } },
            ],
          },
        }),
      );
    });
  });
});

import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { encodeCursor } from '../common/pagination';
import { PrismaService } from '../prisma/prisma.service';
import { SavesService } from './saves.service';

const locationId = '11111111-1111-4111-8111-111111111111';
const userId = 'saver';

describe('Saved places', () => {
  const prisma = {
    location: { findUnique: jest.fn() },
    placeSave: {
      createMany: jest.fn(),
      deleteMany: jest.fn(),
      findMany: jest.fn(),
    },
  };
  const service = new SavesService(prisma as unknown as PrismaService);
  beforeEach(() => {
    jest.resetAllMocks();
    prisma.location.findUnique.mockResolvedValue({ provider: 'geoapify' });
  });

  it('uses ON CONFLICT DO NOTHING, with no public save count', async () => {
    await expect(service.savePlace(userId, locationId)).resolves.toEqual({
      saved: true,
    });
    expect(prisma.placeSave.createMany).toHaveBeenCalledWith({
      data: { userId, locationId },
      skipDuplicates: true,
    });
  });
  it('unsaves only the current user without requiring an existing save', async () => {
    await expect(service.unsavePlace(userId, locationId)).resolves.toEqual({
      saved: false,
    });
    expect(prisma.placeSave.deleteMany).toHaveBeenCalledWith({
      where: { userId, locationId },
    });
  });
  it.each(['savePlace', 'unsavePlace'] as const)(
    '%s rejects unknown locations',
    async (method) => {
      prisma.location.findUnique.mockResolvedValue(null);
      await expect(service[method](userId, locationId)).rejects.toThrow(
        NotFoundException,
      );
      expect(prisma.placeSave.createMany).not.toHaveBeenCalled();
      expect(prisma.placeSave.deleteMany).not.toHaveBeenCalled();
    },
  );
  it.each(['savePlace', 'unsavePlace'] as const)(
    '%s rejects custom pins with the documented error',
    async (method) => {
      prisma.location.findUnique.mockResolvedValue({ provider: 'custom' });
      try {
        await service[method](userId, locationId);
        throw new Error('Expected rejection');
      } catch (error) {
        expect(error).toBeInstanceOf(BadRequestException);
        expect((error as BadRequestException).getResponse()).toMatchObject({
          error: 'custom_location',
        });
      }
      expect(prisma.placeSave.createMany).not.toHaveBeenCalled();
      expect(prisma.placeSave.deleteMany).not.toHaveBeenCalled();
    },
  );
  const fkError = () =>
    new Prisma.PrismaClientKnownRequestError('fk', {
      code: 'P2003',
      clientVersion: 'test',
    });
  it('returns 404 if a place is deleted between validation and insert', async () => {
    prisma.location.findUnique
      .mockResolvedValueOnce({ provider: 'geoapify' })
      .mockResolvedValueOnce(null);
    prisma.placeSave.createMany.mockRejectedValue(fkError());
    await expect(service.savePlace(userId, locationId)).rejects.toThrow(
      NotFoundException,
    );
  });
  it('does not report a user foreign key failure as a missing place', async () => {
    const failure = fkError();
    prisma.placeSave.createMany.mockRejectedValue(failure);
    await expect(service.savePlace(userId, locationId)).rejects.toBe(failure);
  });
  it('does not mask unrelated database errors', async () => {
    const failure = new Error('Database offline');
    prisma.placeSave.createMany.mockRejectedValue(failure);
    await expect(service.savePlace(userId, locationId)).rejects.toBe(failure);
  });
  it('lists only this user, using the shared cursor, one batched location load and a bounded page', async () => {
    prisma.placeSave.findMany.mockResolvedValue([]);
    await expect(service.listSavedPlaces(userId, {})).resolves.toEqual({
      items: [],
      nextCursor: null,
    });
    expect(prisma.placeSave.findMany).toHaveBeenCalledWith({
      where: { userId, location: { provider: { not: 'custom' } } },
      orderBy: [{ createdAt: 'desc' }, { locationId: 'desc' }],
      include: { location: true },
      take: 21,
    });
    expect(prisma.placeSave.findMany).toHaveBeenCalledTimes(1);
  });
  it('rejects a cursor issued to another user before querying', async () => {
    const cursor = encodeCursor('saved-places:someone-else', [
      new Date(),
      locationId,
    ]);
    await expect(service.listSavedPlaces(userId, { cursor })).rejects.toThrow(
      BadRequestException,
    );
    expect(prisma.placeSave.findMany).not.toHaveBeenCalled();
  });
  it('uses the last returned save as the cursor and maps the shared location shape', async () => {
    const date = new Date('2026-11-29T12:00:00.000Z');
    const row = {
      userId,
      locationId,
      createdAt: date,
      location: {
        id: locationId,
        provider: 'geoapify',
        providerPlaceId: 'n1',
        name: 'Cafe',
        address: null,
        latitude: new Prisma.Decimal('38.7'),
        longitude: new Prisma.Decimal('-9.2'),
        city: 'Lisbon',
        region: null,
        countryCode: 'PT',
        category: null,
        ratingCount: 2,
        ratingSum: 9,
        createdBy: null,
        createdAt: date,
        updatedAt: date,
      },
    };
    prisma.placeSave.findMany.mockResolvedValue([
      row,
      { ...row, locationId: '22222222-2222-4222-8222-222222222222' },
    ]);
    const result = await service.listSavedPlaces(userId, { limit: 1 });
    expect(result.items).toHaveLength(1);
    expect(result.items[0]).toMatchObject({
      savedAt: date.toISOString(),
      location: {
        savedByMe: true,
        latitude: 38.7,
        longitude: -9.2,
        rating: { average: 4.5, count: 2 },
      },
    });
    expect(result.nextCursor).toBe(
      encodeCursor(`saved-places:${userId}`, [date, locationId]),
    );
    expect(result.items[0].location).not.toHaveProperty('createdBy');
  });
});

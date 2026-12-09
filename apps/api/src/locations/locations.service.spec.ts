import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { NotFoundException } from '@nestjs/common';
import type { ProviderPlace, ResolveLocationRequest } from 'shared-types';
import type { PlacesService } from '../places/places.service';
import {
  LocationsService,
  locationSaveInclude,
  toLocation,
} from './locations.service';

describe('LocationsService', () => {
  let service: LocationsService;

  const mockPrismaService = {
    location: {
      upsert: jest.fn(),
      findUnique: jest.fn(),
      findUniqueOrThrow: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
  };

  const mockPlacesService = { details: jest.fn(), googlePoint: jest.fn() };

  const userId = 'user_dropper';

  // Autocomplete's place_id for Pastéis de Belém; details returns the OSM ID
  const placeDto: ResolveLocationRequest = {
    kind: 'place',
    placeId: '51a1b2c3d4e5f60718',
  };
  const osmId = 'n398922337';

  const providerPlace: ProviderPlace = {
    kind: 'place',
    placeId: osmId,
    name: 'Pastéis de Belém',
    latitude: 38.697464,
    longitude: -9.203213,
    address: 'R. de Belém 84-92, 1300-085 Lisboa',
    city: 'Lisbon',
    region: 'Lisbon',
    countryCode: 'PT',
    area: 'Belém',
    category: 'food',
  };

  const mockRow = {
    id: '00000000-0000-4000-a000-000000000002',
    provider: 'geoapify',
    providerPlaceId: osmId,
    name: 'Pastéis de Belém',
    address: 'R. de Belém 84-92, 1300-085 Lisboa',
    latitude: new Prisma.Decimal('38.697464'),
    longitude: new Prisma.Decimal('-9.203213'),
    city: 'Lisbon',
    region: 'Lisbon',
    countryCode: 'PT',
    area: 'Belém',
    category: 'food' as const,
    ratingCount: 3,
    ratingSum: 13,
    coordinatesFetchedAt: null,
    unavailableAt: null,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
  };

  const expectedLocation = {
    id: '00000000-0000-4000-a000-000000000002',
    provider: 'geoapify',
    providerPlaceId: osmId,
    name: 'Pastéis de Belém',
    address: 'R. de Belém 84-92, 1300-085 Lisboa',
    latitude: 38.697464,
    longitude: -9.203213,
    city: 'Lisbon',
    region: 'Lisbon',
    countryCode: 'PT',
    area: 'Belém',
    category: 'food',
    rating: { average: 4.3, count: 3 },
  };

  const keyFor = (providerPlaceId: string) => ({
    provider_providerPlaceId: { provider: 'geoapify', providerPlaceId },
  });
  const where = keyFor(osmId);

  beforeEach(() => {
    jest.clearAllMocks();
    mockPrismaService.location.findUnique.mockResolvedValue(null);
    mockPlacesService.details.mockResolvedValue(providerPlace);

    service = new LocationsService(
      mockPrismaService as unknown as PrismaService,
      mockPlacesService as unknown as PlacesService,
    );
  });

  describe('resolve a place from search', () => {
    it("stores what Geoapify returns under the place's stable ID", async () => {
      mockPrismaService.location.upsert.mockResolvedValue(mockRow);

      await expect(service.resolve(userId, placeDto)).resolves.toEqual({
        kind: 'place',
        location: expectedLocation,
      });

      expect(mockPlacesService.details).toHaveBeenCalledWith(
        '51a1b2c3d4e5f60718',
        undefined,
      );
      expect(mockPrismaService.location.upsert).toHaveBeenCalledWith({
        where,
        create: {
          provider: 'geoapify',
          providerPlaceId: osmId,
          name: 'Pastéis de Belém',
          latitude: 38.697464,
          longitude: -9.203213,
          address: 'R. de Belém 84-92, 1300-085 Lisboa',
          city: 'Lisbon',
          region: 'Lisbon',
          countryCode: 'PT',
          area: 'Belém',
          category: 'food',
        },
        update: {},
        include: locationSaveInclude(userId),
      });
    });

    it('returns a place already on Yuji without calling Geoapify', async () => {
      mockPrismaService.location.findUnique.mockResolvedValue(mockRow);

      await expect(
        service.resolve(userId, { kind: 'place', placeId: osmId }),
      ).resolves.toEqual({ kind: 'place', location: expectedLocation });

      expect(mockPrismaService.location.findUnique).toHaveBeenCalledWith({
        where,
        include: locationSaveInclude(userId),
      });
      expect(mockPlacesService.details).not.toHaveBeenCalled();
      expect(mockPrismaService.location.upsert).not.toHaveBeenCalled();
    });

    it('fills in the area of a place that has none, and only the area', async () => {
      mockPrismaService.location.findUnique.mockResolvedValue({
        ...mockRow,
        area: null,
      });
      mockPrismaService.location.updateMany.mockResolvedValue({ count: 1 });

      await expect(
        service.resolve(userId, { kind: 'place', placeId: osmId }),
      ).resolves.toEqual({ kind: 'place', location: expectedLocation });

      expect(mockPlacesService.details).toHaveBeenCalledWith(osmId);
      expect(mockPrismaService.location.updateMany).toHaveBeenCalledWith({
        where: { id: mockRow.id, area: null },
        data: { area: 'Belém' },
      });
      expect(mockPrismaService.location.upsert).not.toHaveBeenCalled();
    });

    it('still resolves a place with no area when Geoapify fails', async () => {
      mockPrismaService.location.findUnique.mockResolvedValue({
        ...mockRow,
        area: null,
      });
      mockPlacesService.details.mockRejectedValue(new Error('Geoapify down'));

      await expect(
        service.resolve(userId, { kind: 'place', placeId: osmId }),
      ).resolves.toMatchObject({ location: { id: mockRow.id, area: null } });
      expect(mockPrismaService.location.updateMany).not.toHaveBeenCalled();
    });

    it('fills in the area when an autocomplete ID finds an old row', async () => {
      mockPrismaService.location.upsert.mockResolvedValue({
        ...mockRow,
        area: null,
      });
      mockPrismaService.location.updateMany.mockResolvedValue({ count: 1 });

      await expect(service.resolve(userId, placeDto)).resolves.toMatchObject({
        location: { area: 'Belém' },
      });
      expect(mockPrismaService.location.updateMany).toHaveBeenCalledWith({
        where: { id: mockRow.id, area: null },
        data: { area: 'Belém' },
      });
    });

    it("prefers the app's category over Geoapify's when it creates the row", async () => {
      mockPrismaService.location.upsert.mockResolvedValue({
        ...mockRow,
        category: 'sightseeing',
      });
      const result = await service.resolve(userId, {
        ...placeDto,
        category: 'sightseeing',
      });
      const [[args]] = mockPrismaService.location.upsert.mock.calls as [
        [{ create: { category: unknown }; update: unknown }],
      ];
      expect(args.create.category).toBe('sightseeing');
      // First write wins: an existing place's category never changes
      expect(args.update).toEqual({});
      expect(result).toMatchObject({ location: { category: 'sightseeing' } });
    });

    it('propagates a place Geoapify does not know', async () => {
      const error = new NotFoundException('Place not found');
      mockPlacesService.details.mockRejectedValue(error);

      await expect(service.resolve(userId, placeDto)).rejects.toThrow(error);
      expect(mockPrismaService.location.upsert).not.toHaveBeenCalled();
    });

    it('returns the existing row when a concurrent resolve wins the race', async () => {
      mockPrismaService.location.upsert.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
          code: 'P2002',
          clientVersion: 'test',
        }),
      );
      mockPrismaService.location.findUniqueOrThrow.mockResolvedValue(mockRow);

      await expect(service.resolve(userId, placeDto)).resolves.toEqual({
        kind: 'place',
        location: expectedLocation,
      });

      expect(mockPrismaService.location.findUniqueOrThrow).toHaveBeenCalledWith(
        { where, include: locationSaveInclude(userId) },
      );
    });

    it('rethrows unexpected database errors', async () => {
      const error = new Error('Database unavailable');
      mockPrismaService.location.upsert.mockRejectedValue(error);

      await expect(service.resolve(userId, placeDto)).rejects.toThrow(error);
      expect(
        mockPrismaService.location.findUniqueOrThrow,
      ).not.toHaveBeenCalled();
    });

    it('counts a legacy Mapbox row as saveable', () => {
      expect(
        toLocation({
          ...mockRow,
          provider: 'geoapify',
          createdBy: null,
          saves: [{}],
          bucketItems: [],
        }).savedByMe,
      ).toBe(true);
    });
  });

  describe('resolve a Google place (LOC-7)', () => {
    const googleId = 'ChIJ_tatte_harvard_square';
    const googleRow = {
      ...mockRow,
      provider: 'google',
      providerPlaceId: googleId,
      name: null,
      address: null,
      city: null,
      region: null,
      countryCode: null,
      area: null,
      coordinatesFetchedAt: new Date('2026-12-01T00:00:00.000Z'),
      createdBy: null,
      saves: [],
      bucketItems: [],
    };
    const point = {
      placeId: googleId,
      latitude: 42.3726,
      longitude: -71.117,
      category: 'food' as const,
    };

    it('stores only the place ID, coordinates, when they were fetched and the category', async () => {
      mockPlacesService.googlePoint.mockResolvedValue(point);
      mockPrismaService.location.upsert.mockResolvedValue(googleRow);
      await service.resolve(userId, {
        kind: 'place',
        placeId: googleId,
        sessionToken: 'session-token-1',
      });
      expect(mockPlacesService.googlePoint).toHaveBeenCalledWith(
        googleId,
        'session-token-1',
      );
      expect(mockPlacesService.details).not.toHaveBeenCalled();
      const [[{ create }]] = mockPrismaService.location.upsert.mock.calls as [
        [{ create: Record<string, unknown> }],
      ];
      expect(Object.keys(create).sort()).toEqual(
        [
          'category',
          'coordinatesFetchedAt',
          'latitude',
          'longitude',
          'provider',
          'providerPlaceId',
        ].sort(),
      );
      expect(create).toMatchObject({
        provider: 'google',
        providerPlaceId: googleId,
        latitude: 42.3726,
        category: 'food',
      });
    });

    it('returns a Google place already on Yuji without calling Google', async () => {
      mockPrismaService.location.findUnique.mockResolvedValue(googleRow);
      const result = await service.resolve(userId, {
        kind: 'place',
        placeId: googleId,
      });
      expect(mockPlacesService.googlePoint).not.toHaveBeenCalled();
      expect(result).toMatchObject({
        location: { provider: 'google', name: 'Place', latitude: 38.697464 },
      });
    });

    it('fetches coordinates again for a row whose coordinates expired', async () => {
      mockPrismaService.location.findUnique.mockResolvedValue({
        ...googleRow,
        latitude: null,
        longitude: null,
      });
      mockPlacesService.googlePoint.mockResolvedValue(point);
      const result = await service.resolve(userId, {
        kind: 'place',
        placeId: googleId,
      });
      expect(mockPrismaService.location.update).toHaveBeenCalledWith({
        where: { id: googleRow.id },
        data: expect.objectContaining({
          latitude: 42.3726,
          longitude: -71.117,
        }) as unknown,
      });
      expect(result).toMatchObject({ location: { latitude: 42.3726 } });
    });

    it('marks a place Google removed as unavailable in the response', () => {
      expect(
        toLocation({ ...googleRow, unavailableAt: new Date() }),
      ).toMatchObject({ unavailable: true, name: 'Place' });
      expect(toLocation(googleRow)).not.toHaveProperty('unavailable');
    });
  });

  describe('resolve a custom location', () => {
    it('returns the name without a place ID or a database write', async () => {
      await expect(
        service.resolve(userId, {
          kind: 'custom',
          name: "Tia Rosa's kitchen",
        }),
      ).resolves.toEqual({ kind: 'custom', name: "Tia Rosa's kitchen" });

      expect(mockPrismaService.location.upsert).not.toHaveBeenCalled();
      expect(mockPrismaService.location.create).not.toHaveBeenCalled();
      expect(
        mockPrismaService.location.findUniqueOrThrow,
      ).not.toHaveBeenCalled();
    });
  });

  describe('resolve a dropped pin', () => {
    const pin: ResolveLocationRequest = {
      kind: 'pin',
      name: 'Secret beach',
      latitude: 38.68,
      longitude: -9.32,
    };
    const pinRow = (providerPlaceId: string) => ({
      ...mockRow,
      id: `pin-${providerPlaceId}`,
      provider: 'custom',
      providerPlaceId,
      name: 'Secret beach',
      address: null,
      latitude: new Prisma.Decimal('38.68'),
      longitude: new Prisma.Decimal('-9.32'),
      city: null,
      region: null,
      countryCode: null,
      area: null,
      category: null,
      ratingCount: 0,
      ratingSum: 0,
      createdBy: userId,
    });

    beforeEach(() => {
      mockPrismaService.location.create.mockImplementation(
        ({ data }: { data: { providerPlaceId: string } }) =>
          Promise.resolve(pinRow(data.providerPlaceId)),
      );
    });

    it('creates a custom row owned by the user, with a generated id', async () => {
      const result = await service.resolve(userId, pin);

      const [[{ data }]] = mockPrismaService.location.create.mock.calls as [
        [{ data: Record<string, unknown> }],
      ];
      expect(data).toEqual({
        provider: 'custom',
        providerPlaceId: expect.stringMatching(
          /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
        ) as unknown,
        name: 'Secret beach',
        latitude: 38.68,
        longitude: -9.32,
        category: null,
        createdBy: userId,
      });
      expect(result).toEqual({
        kind: 'pin',
        location: {
          id: `pin-${data.providerPlaceId as string}`,
          provider: 'custom',
          providerPlaceId: data.providerPlaceId,
          name: 'Secret beach',
          address: null,
          latitude: 38.68,
          longitude: -9.32,
          city: null,
          region: null,
          countryCode: null,
          area: null,
          category: null,
          rating: null,
          savedByMe: false,
        },
      });
      // created_by isn't part of the response
      expect(result).not.toHaveProperty('location.createdBy');
      expect(mockPrismaService.location.upsert).not.toHaveBeenCalled();
    });

    it('never reuses a row: the same pin twice makes two rows', async () => {
      const first = await service.resolve(userId, pin);
      const second = await service.resolve(userId, pin);

      expect(mockPrismaService.location.create).toHaveBeenCalledTimes(2);
      expect(first.kind === 'pin' && first.location.id).not.toBe(
        second.kind === 'pin' && second.location.id,
      );
    });
  });
});

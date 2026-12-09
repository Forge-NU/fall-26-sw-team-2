import { INestApplication, ServiceUnavailableException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { App } from 'supertest/types';
import { GooglePlaceNotFoundError } from '../src/places/google-places.client';
import { PlacesService } from '../src/places/places.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { GoogleCoordinatesService } from '../src/locations/google-coordinates';
import {
  createTestApp,
  googleMock,
  googlePlace,
  resetGoogleMock,
} from './utils/test-app';

const DAY_MS = 24 * 60 * 60 * 1000;

// #262 LOC-7: Google coordinates are refreshed after 27 days and never kept
// past 30
describe('Google coordinates refresh (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let job: GoogleCoordinatesService;
  const prefix = `ChIJ_refresh_${randomUUID()}`;
  const now = new Date();
  const daysAgo = (days: number) => new Date(now.getTime() - days * DAY_MS);

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    job = new GoogleCoordinatesService(prisma, app.get(PlacesService));
  });

  afterEach(async () => {
    resetGoogleMock();
    await prisma.location.deleteMany({
      where: { providerPlaceId: { startsWith: prefix } },
    });
  });

  afterAll(async () => {
    await app.close();
  });

  const googleRow = (suffix: string, fetchedDaysAgo: number) =>
    prisma.location.create({
      data: {
        provider: 'google',
        providerPlaceId: `${prefix}_${suffix}`,
        latitude: 1,
        longitude: 2,
        coordinatesFetchedAt: daysAgo(fetchedDaysAgo),
      },
    });

  const reload = (id: string) =>
    prisma.location.findUniqueOrThrow({ where: { id } });

  it('refreshes rows fetched 27+ days ago and leaves newer ones', async () => {
    const old = await googleRow('old', 28);
    const fresh = await googleRow('fresh', 10);
    googleMock.get.mockImplementation((path: string) =>
      Promise.resolve(
        googlePlace({
          id: decodeURIComponent(path.replace('/places/', '')),
          name: 'ignored',
          latitude: 42.5,
          longitude: -71.5,
        }),
      ),
    );

    const result = await job.run(now, 1000);

    expect(result.refreshed).toBeGreaterThanOrEqual(1);
    const refreshed = await reload(old.id);
    expect(refreshed.latitude?.toNumber()).toBe(42.5);
    expect(refreshed.coordinatesFetchedAt!.getTime()).toBeGreaterThan(
      daysAgo(1).getTime(),
    );
    // Asked for Essentials fields only, never the name
    const calledFor = googleMock.get.mock.calls.filter(([p]) =>
      p.includes(prefix),
    );
    expect(calledFor).toHaveLength(1);
    expect(calledFor[0][1]).toBe('id,location,types');
    expect((await reload(fresh.id)).latitude?.toNumber()).toBe(1);
  });

  it('marks a place Google removed as unavailable and keeps the row', async () => {
    const gone = await googleRow('gone', 28);
    googleMock.get.mockImplementation((path: string) =>
      path.includes(prefix)
        ? Promise.reject(new GooglePlaceNotFoundError())
        : Promise.reject(new Error('not this test')),
    );

    await job.run(now, 1000);

    const row = await reload(gone.id);
    expect(row.unavailableAt).not.toBeNull();
    // Still within 30 days, so the coordinates stay for now
    expect(row.latitude?.toNumber()).toBe(1);
  });

  it('clears coordinates that reach 30 days without a refresh', async () => {
    const stale = await googleRow('stale', 31);
    googleMock.get.mockRejectedValue(
      new ServiceUnavailableException('Place search is unavailable'),
    );

    const result = await job.run(now, 1000);

    expect(result.cleared).toBeGreaterThanOrEqual(1);
    const row = await reload(stale.id);
    expect(row.latitude).toBeNull();
    expect(row.longitude).toBeNull();
  });

  it('never touches Geoapify or custom rows', async () => {
    const geoapify = await prisma.location.create({
      data: {
        provider: 'geoapify',
        providerPlaceId: `${prefix}_n1`,
        name: 'Geoapify place',
        latitude: 1,
        longitude: 2,
      },
    });
    await job.run(new Date(now.getTime() + 400 * DAY_MS), 1000);
    expect((await reload(geoapify.id)).latitude?.toNumber()).toBe(1);
  });

  it('rejects Google content and a Google row without a fetch time', async () => {
    await expect(
      prisma.location.create({
        data: {
          provider: 'google',
          providerPlaceId: `${prefix}_named`,
          name: 'Tatte',
          latitude: 1,
          longitude: 2,
          coordinatesFetchedAt: now,
        },
      }),
    ).rejects.toThrow();
    await expect(
      prisma.location.create({
        data: {
          provider: 'google',
          providerPlaceId: `${prefix}_nofetch`,
          latitude: 1,
          longitude: 2,
        },
      }),
    ).rejects.toThrow();
    await expect(
      prisma.location.create({
        data: {
          provider: 'geoapify',
          providerPlaceId: `${prefix}_nameless`,
          latitude: 1,
          longitude: 2,
        },
      }),
    ).rejects.toThrow();
  });
});

import {
  ExecutionContext,
  INestApplication,
  UnauthorizedException,
  ValidationPipe,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'crypto';
import { Request } from 'express';
import { AppModule } from '../../src/app.module';
import { ClerkAuthGuard } from '../../src/auth/clerk-auth.guard';
import { HttpExceptionFilter } from '../../src/common/filters/http-exception.filter';
import { PrismaService } from '../../src/prisma/prisma.service';
import { StorageService } from '../../src/storage/storage.service';
import { GeoapifyClient } from '../../src/places/geoapify.client';
import {
  GooglePlaceNotFoundError,
  GooglePlacesClient,
} from '../../src/places/google-places.client';

// E2E tests run against the local Postgres (docker compose up -d, then
// npx prisma migrate deploy). Clerk is replaced by an `x-test-user` header,
// and S3 by a mock so tests can check which objects get deleted.

export const storageMock = {
  getReadUrl: jest.fn((key: string) =>
    Promise.resolve(`https://s3.test/${key}`),
  ),
  getUploadUrl: jest.fn((key: string) =>
    Promise.resolve({
      url: `https://s3.test/upload/${key}`,
      expiresAt: new Date(Date.now() + 15 * 60 * 1000),
    }),
  ),
  deleteObjects: jest.fn(() => Promise.resolve()),
  deleteObjectsStrict: jest.fn(() => Promise.resolve()),
  listKeys: jest.fn(() => Promise.resolve([] as string[])),
};

// Geoapify is never called from tests. By default place details answers any
// OSM ID ("n123") with a place of that ID named "Place n123", and any
// Geoapify place_id with nothing; tests set other answers with
// geoapifyMock.get.mockImplementation.
export function defaultGeoapify(path: string, params: Record<string, string>) {
  if (path === '/v2/place-details' && params.osm_id) {
    const id = `${params.osm_type}${params.osm_id}`;
    return Promise.resolve({
      features: [geoapifyFeature({ osmId: id, name: `Place ${id}` })],
    });
  }
  if (path.startsWith('/v1/')) return Promise.resolve({ results: [] });
  return Promise.resolve({ features: [] });
}

export const geoapifyMock = {
  get: jest.fn<Promise<unknown>, [string, Record<string, string>]>(
    defaultGeoapify,
  ),
};

/** A Geoapify place feature, as /v2/place-details and /v2/places return it */
export function geoapifyFeature({
  osmId,
  name,
  lat = 38.697464,
  lon = -9.203213,
  categories = ['catering.restaurant'],
}: {
  osmId: string;
  name: string;
  lat?: number;
  lon?: number;
  categories?: string[];
}) {
  return {
    properties: {
      place_id: `51${Buffer.from(osmId).toString('hex')}`,
      name,
      address_line1: name,
      address_line2: 'R. de Belém 84-92, 1300-085 Lisboa, Portugal',
      street: 'R. de Belém',
      housenumber: '84-92',
      city: 'Lisbon',
      state: 'Lisbon',
      country_code: 'pt',
      categories,
      lat,
      lon,
      datasource: {
        raw: { osm_type: osmId[0], osm_id: Number(osmId.slice(1)) },
      },
    },
  };
}

// Google Places is never called from tests either (LOC-6 #261). By default
// Place Details answers any place ID starting "ChIJ" with a place of that ID
// named "Place <id>", and anything else with a 404; autocomplete and Nearby
// Search find nothing. Tests set other answers with googleMock.get/post.
export function defaultGoogleGet(path: string) {
  const id = decodeURIComponent(path.replace(/^\/places\//, ''));
  if (path.startsWith('/places/') && id.startsWith('ChIJ')) {
    return Promise.resolve(googlePlace({ id, name: `Place ${id}` }));
  }
  return Promise.reject(new GooglePlaceNotFoundError());
}

export function defaultGooglePost(path: string) {
  if (path === '/places:autocomplete') return Promise.resolve({});
  return Promise.resolve({ places: [] });
}

export const googleMock = {
  get: jest.fn<Promise<unknown>, [string, string, Record<string, string>?]>(
    defaultGoogleGet,
  ),
  post: jest.fn<Promise<unknown>, [string, string, unknown]>(defaultGooglePost),
};

export function resetGoogleMock() {
  googleMock.get.mockReset();
  googleMock.get.mockImplementation(defaultGoogleGet);
  googleMock.post.mockReset();
  googleMock.post.mockImplementation(defaultGooglePost);
}

/** A Google place, as Place Details and Nearby Search return it */
export function googlePlace({
  id,
  name,
  latitude = 42.3726,
  longitude = -71.117,
  types = ['cafe', 'bakery'],
}: {
  id: string;
  name: string;
  latitude?: number;
  longitude?: number;
  types?: string[];
}) {
  return {
    id,
    displayName: { text: name },
    formattedAddress: '1288 Massachusetts Ave, Cambridge, MA 02138, USA',
    location: { latitude, longitude },
    types,
    addressComponents: [
      { longText: 'Harvard Square', types: ['neighborhood'] },
      { longText: 'Cambridge', types: ['locality'] },
      { longText: 'Massachusetts', types: ['administrative_area_level_1'] },
      { longText: 'United States', shortText: 'US', types: ['country'] },
    ],
  };
}

const fakeAuthGuard = {
  canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<Request>();
    const userId = request.header('x-test-user');
    if (!userId) throw new UnauthorizedException();
    (request as Request & { user: { userId: string } }).user = { userId };
    return true;
  },
};

export async function createTestApp() {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideGuard(ClerkAuthGuard)
    .useValue(fakeAuthGuard)
    .overrideProvider(StorageService)
    .useValue(storageMock)
    .overrideProvider(GeoapifyClient)
    .useValue(geoapifyMock)
    .overrideProvider(GooglePlacesClient)
    .useValue(googleMock)
    .compile();

  // rawBody, like main.ts, so the Clerk webhook can verify its signature
  const app: INestApplication = moduleRef.createNestApplication({
    rawBody: true,
  });
  // Same prefix, pipe and filter as main.ts
  app.setGlobalPrefix('api');
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  app.useGlobalFilters(new HttpExceptionFilter());
  await app.init();

  return { app, prisma: app.get(PrismaService) };
}

// Creates a user with a unique ID. Deleting it at the end of a test file
// cascades to everything it owns.
export async function createTestUser(prisma: PrismaService, name: string) {
  const suffix = randomUUID().slice(0, 8);
  return prisma.user.create({
    data: {
      id: `user_test_${name}_${suffix}`,
      email: `${name}_${suffix}@example.com`,
      firstName: name,
      lastName: 'Test',
      username: `test_${name}_${suffix}`,
    },
  });
}

export function isoDate(offsetDays = 0) {
  const now = new Date();
  return new Date(
    Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate() + offsetDays,
    ),
  )
    .toISOString()
    .slice(0, 10);
}

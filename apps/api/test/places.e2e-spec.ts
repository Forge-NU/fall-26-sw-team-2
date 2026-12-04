import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { User } from '../src/generated/prisma/client';
import { PrismaService } from '../src/prisma/prisma.service';
import {
  createTestApp,
  createTestUser,
  defaultGeoapify,
  geoapifyFeature,
  geoapifyMock,
} from './utils/test-app';

// LOC-4 #217: the app's place search goes through these, never to Geoapify
describe('Places (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let user: User;

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    user = await createTestUser(prisma, 'searcher');
  });

  afterEach(() => {
    geoapifyMock.get.mockReset();
    geoapifyMock.get.mockImplementation(defaultGeoapify);
  });

  afterAll(async () => {
    await prisma.user.delete({ where: { id: user.id } });
    await app.close();
  });

  const get = (path: string, query: Record<string, string | number>) =>
    request(app.getHttpServer())
      .get(`/api/places/${path}`)
      .query(query)
      .set({ 'x-test-user': user.id });

  it.each(['autocomplete', 'details', 'category', 'geocode'])(
    'needs a signed-in user for %s',
    async (path) => {
      await request(app.getHttpServer()).get(`/api/places/${path}`).expect(401);
    },
  );

  describe('GET /api/places/autocomplete', () => {
    it('returns suggestions for amenities in the viewport', async () => {
      geoapifyMock.get.mockResolvedValue({
        results: [
          {
            place_id: '5146f35b',
            name: 'Tivoli Gardens',
            address_line1: 'Tivoli Gardens',
            address_line2: 'Vesterbrogade, 1609 Copenhagen, Denmark',
            result_type: 'amenity',
            category: 'entertainment.theme_park',
            lat: 55.67,
            lon: 12.57,
          },
        ],
      });
      const res = await get('autocomplete', {
        q: 'tivoli',
        west: 12.5,
        south: 55.6,
        east: 12.6,
        north: 55.7,
      }).expect(200);
      expect(res.body).toEqual([
        {
          placeId: '5146f35b',
          name: 'Tivoli Gardens',
          description: 'Vesterbrogade, 1609 Copenhagen, Denmark',
          featureType: 'poi',
          latitude: 55.67,
          longitude: 12.57,
          category: 'activities',
        },
      ]);
      expect(geoapifyMock.get).toHaveBeenCalledWith(
        '/v1/geocode/autocomplete',
        expect.objectContaining({
          type: 'amenity',
          filter: 'rect:12.5,55.6,12.6,55.7',
        }),
      );
    });

    it.each([
      [{ q: 'a' }],
      [{ q: 'tivoli', scope: 'cities' }],
      [{ q: 'tivoli', category: 'nightlife' }],
      [{ q: 'tivoli', west: 'x' }],
      [{ q: 'tivoli', radiusKm: 5000 }],
      [{ q: 'tivoli', countryCode: 'DNK' }],
    ])('rejects %p', async (query) => {
      await get('autocomplete', query).expect(400);
      expect(geoapifyMock.get).not.toHaveBeenCalled();
    });
  });

  describe('GET /api/places/details', () => {
    it('returns the place with its stable ID', async () => {
      const res = await get('details', { id: 'w314752241' }).expect(200);
      expect(res.body).toMatchObject({
        kind: 'place',
        placeId: 'w314752241',
        name: 'Place w314752241',
      });
    });

    it('is a 404 for a place Geoapify does not know', async () => {
      await get('details', { id: '5146f35bcf6b23294059' }).expect(404);
    });

    it('rejects an ID of another shape', async () => {
      await get('details', { id: '../v1/geocode' }).expect(400);
    });
  });

  describe('GET /api/places/category', () => {
    it('returns places of the category in the box', async () => {
      geoapifyMock.get.mockResolvedValue({
        features: [geoapifyFeature({ osmId: 'n42', name: 'Casa' })],
      });
      const res = await get('category', {
        category: 'food',
        west: -9.2,
        south: 38.69,
        east: -9.12,
        north: 38.73,
      }).expect(200);
      expect(res.body).toEqual([
        expect.objectContaining({ placeId: 'n42', category: 'food' }),
      ]);
    });

    it('needs the whole box', async () => {
      await get('category', { category: 'food', west: 1 }).expect(400);
    });
  });

  describe('GET /api/places/geocode', () => {
    it('returns a null point when nothing matches', async () => {
      await get('geocode', { q: 'nowhere' }).expect(200, { point: null });
    });
  });
});

import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { User } from '../src/generated/prisma/client';
import { PrismaService } from '../src/prisma/prisma.service';
import {
  createTestApp,
  createTestUser,
  defaultGeoapify,
  geoapifyMock,
  googleMock,
  googlePlace,
  resetGoogleMock,
} from './utils/test-app';

// LOC-4 #217, LOC-6 #261: the app's place search goes through these, never
// to Google or Geoapify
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
    resetGoogleMock();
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
    it('returns Google points of interest, biased to the viewport', async () => {
      googleMock.post.mockResolvedValue({
        suggestions: [
          {
            placePrediction: {
              placeId: 'ChIJ_chelsea_high_school',
              structuredFormat: {
                mainText: { text: 'Chelsea High School' },
                secondaryText: { text: 'Everett Avenue, Chelsea, MA, USA' },
              },
              types: ['secondary_school', 'establishment'],
            },
          },
          {
            placePrediction: {
              placeId: 'ChIJ_chelsea_city',
              structuredFormat: { mainText: { text: 'Chelsea' } },
              types: ['locality', 'political'],
            },
          },
        ],
      });
      const res = await get('autocomplete', {
        q: 'Chelsea High School',
        west: -71.1,
        south: 42.3,
        east: -71.0,
        north: 42.4,
        sessionToken: 'b1946ac9-2492-4a6b-9e1f-4e9c5a5f0b1d',
      }).expect(200);
      expect(res.body).toEqual([
        {
          placeId: 'ChIJ_chelsea_high_school',
          name: 'Chelsea High School',
          description: 'Everett Avenue, Chelsea, MA, USA',
          featureType: 'poi',
          latitude: null,
          longitude: null,
          category: null,
        },
      ]);
      expect(geoapifyMock.get).not.toHaveBeenCalled();
      expect(googleMock.post).toHaveBeenCalledWith(
        '/places:autocomplete',
        expect.any(String),
        expect.objectContaining({
          input: 'Chelsea High School',
          sessionToken: 'b1946ac9-2492-4a6b-9e1f-4e9c5a5f0b1d',
          locationBias: expect.objectContaining({
            rectangle: expect.any(Object) as unknown,
          }) as unknown,
        }),
      );
    });

    it('still finds cities and countries at Geoapify for scope=area', async () => {
      geoapifyMock.get.mockImplementation((_path, params) =>
        Promise.resolve({
          results:
            params.type === 'city'
              ? [
                  {
                    place_id: '51a1b2c3d4e5f60718',
                    name: 'Medellín',
                    result_type: 'city',
                    lat: 6.24,
                    lon: -75.58,
                  },
                ]
              : [],
        }),
      );
      const res = await get('autocomplete', {
        q: 'Medellin',
        scope: 'area',
      }).expect(200);
      expect(res.body).toEqual([
        expect.objectContaining({ name: 'Medellín', featureType: 'place' }),
      ]);
      expect(googleMock.post).not.toHaveBeenCalled();
    });

    it.each([
      [{ q: 'a' }],
      [{ q: 'tivoli', scope: 'cities' }],
      [{ q: 'tivoli', category: 'nightlife' }],
      [{ q: 'tivoli', west: 'x' }],
      [{ q: 'tivoli', radiusKm: 5000 }],
      [{ q: 'tivoli', countryCode: 'DNK' }],
      [{ q: 'tivoli', sessionToken: 'has spaces in it' }],
    ])('rejects %p', async (query) => {
      await get('autocomplete', query).expect(400);
      expect(geoapifyMock.get).not.toHaveBeenCalled();
      expect(googleMock.post).not.toHaveBeenCalled();
    });
  });

  describe('GET /api/places/details', () => {
    it('looks a Google place ID up at Google', async () => {
      const res = await get('details', {
        id: 'ChIJ_tatte_harvard',
        sessionToken: 'b1946ac9-2492-4a6b-9e1f-4e9c5a5f0b1d',
      }).expect(200);
      expect(res.body).toMatchObject({
        kind: 'place',
        placeId: 'ChIJ_tatte_harvard',
        name: 'Place ChIJ_tatte_harvard',
        city: 'Cambridge',
        countryCode: 'US',
        category: 'food',
      });
      expect(googleMock.get).toHaveBeenCalledWith(
        '/places/ChIJ_tatte_harvard',
        expect.any(String),
        {
          languageCode: 'en',
          sessionToken: 'b1946ac9-2492-4a6b-9e1f-4e9c5a5f0b1d',
        },
      );
    });

    it('is a 404 for a place Google does not know', async () => {
      await get('details', { id: 'EiQ_not_a_real_place' }).expect(404);
    });

    it('returns a Geoapify place with its stable ID', async () => {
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
    it('returns Google places of the category in the box', async () => {
      googleMock.post.mockResolvedValue({
        places: [
          googlePlace({
            id: 'ChIJ_casa_lisbon',
            name: 'Casa',
            latitude: 38.7,
            longitude: -9.15,
            types: ['restaurant'],
          }),
        ],
      });
      const res = await get('category', {
        category: 'food',
        west: -9.2,
        south: 38.69,
        east: -9.12,
        north: 38.73,
      }).expect(200);
      expect(res.body).toEqual([
        expect.objectContaining({
          placeId: 'ChIJ_casa_lisbon',
          category: 'food',
        }),
      ]);
      expect(googleMock.post).toHaveBeenCalledWith(
        '/places:searchNearby',
        expect.any(String),
        expect.objectContaining({
          includedTypes: expect.arrayContaining(['restaurant']) as unknown,
        }),
      );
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

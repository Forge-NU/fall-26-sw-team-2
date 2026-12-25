import { NotFoundException } from '@nestjs/common';
import {
  GeoapifyBadRequestError,
  type GeoapifyClient,
} from './geoapify.client';
import {
  GooglePlaceNotFoundError,
  type GooglePlacesClient,
} from './google-places.client';
import { PlacesService } from './places.service';

describe('PlacesService', () => {
  const get = jest.fn<Promise<unknown>, [string, Record<string, string>]>();
  const googleGet = jest.fn<
    Promise<unknown>,
    [string, string, Record<string, string>?]
  >();
  const googlePost = jest.fn<Promise<unknown>, [string, string, unknown]>();
  const service = new PlacesService(
    { get } as unknown as GeoapifyClient,
    { get: googleGet, post: googlePost } as unknown as GooglePlacesClient,
  );

  const prediction = (placeId: string, types: string[], name = placeId) => ({
    placePrediction: {
      placeId,
      structuredFormat: {
        mainText: { text: name },
        secondaryText: { text: 'Boston, MA, USA' },
      },
      types,
    },
  });
  const googlePlace = (over: Record<string, unknown> = {}) => ({
    id: 'ChIJ_tatte_harvard_sq',
    displayName: { text: 'Tatte Bakery & Cafe' },
    formattedAddress: '1288 Massachusetts Ave, Cambridge, MA 02138, USA',
    location: { latitude: 42.3726, longitude: -71.117 },
    types: ['cafe', 'bakery', 'food_store'],
    addressComponents: [
      { longText: 'Cambridge', shortText: 'Cambridge', types: ['locality'] },
      { longText: 'United States', shortText: 'US', types: ['country'] },
    ],
    ...over,
  });

  const row = (over: Record<string, unknown>) => ({
    place_id: 'abc123',
    name: 'Place',
    lat: 1,
    lon: 2,
    result_type: 'amenity',
    ...over,
  });

  beforeEach(() => {
    get.mockReset();
  });

  beforeEach(() => {
    googleGet.mockReset();
    googlePost.mockReset();
  });

  describe('autocomplete', () => {
    it('asks Google for a poi search, biased to the viewport, with the session token', async () => {
      googlePost.mockResolvedValue({ suggestions: [] });
      await service.autocomplete({
        q: 'tatte',
        west: -71.2,
        south: 42.3,
        east: -71.0,
        north: 42.4,
        latitude: 1,
        longitude: 1,
        radiusKm: 50,
        sessionToken: 'session-token-1',
      });
      expect(get).not.toHaveBeenCalled();
      const [path, fields, body] = googlePost.mock.calls[0];
      expect(path).toBe('/places:autocomplete');
      expect(fields).not.toContain('displayName');
      expect(body).toEqual({
        input: 'tatte',
        languageCode: 'en',
        sessionToken: 'session-token-1',
        locationBias: {
          rectangle: {
            low: { latitude: 42.3, longitude: -71.2 },
            high: { latitude: 42.4, longitude: -71.0 },
          },
        },
      });
    });

    it('biases to a circle, capped at Google’s 50 km, without a viewport', async () => {
      googlePost.mockResolvedValue({ suggestions: [] });
      await service.autocomplete({
        q: 'pena',
        latitude: 38.72231,
        longitude: -9.13931,
        radiusKm: 250,
      });
      expect(googlePost.mock.calls[0][2]).toMatchObject({
        locationBias: {
          circle: {
            center: { latitude: 38.7223, longitude: -9.1393 },
            radius: 50_000,
          },
        },
      });
    });

    it('limits to the country when that is all there is', async () => {
      googlePost.mockResolvedValue({ suggestions: [] });
      await service.autocomplete({ q: 'pena', countryCode: 'PT' });
      expect(googlePost.mock.calls[0][2]).toMatchObject({
        includedRegionCodes: ['pt'],
      });
      expect(googlePost.mock.calls[0][2]).not.toHaveProperty('locationBias');
    });

    it('skips a viewport that crosses the antimeridian', async () => {
      googlePost.mockResolvedValue({ suggestions: [] });
      await service.autocomplete({
        q: 'fiji',
        west: 170,
        south: -20,
        east: -170,
        north: -10,
      });
      expect(googlePost.mock.calls[0][2]).not.toHaveProperty('locationBias');
    });

    it('keeps points of interest only, without coordinates, at most 8', async () => {
      googlePost.mockResolvedValue({
        suggestions: [
          prediction('ChIJ_chelsea_city', ['locality', 'political']),
          prediction('ChIJ_chelsea_high', [
            'secondary_school',
            'establishment',
          ]),
          ...Array.from({ length: 10 }, (_, i) =>
            prediction(`ChIJ_restaurant_${i}`, ['restaurant', 'establishment']),
          ),
        ],
      });
      const results = await service.autocomplete({ q: 'chelsea' });
      expect(results).toHaveLength(8);
      expect(results[0]).toEqual({
        placeId: 'ChIJ_chelsea_high',
        name: 'ChIJ_chelsea_high',
        description: 'Boston, MA, USA',
        featureType: 'poi',
        latitude: null,
        longitude: null,
        category: null,
      });
      expect(results.map((r) => r.placeId)).not.toContain('ChIJ_chelsea_city');
    });

    it("keeps only the chip's category", async () => {
      googlePost.mockResolvedValue({
        suggestions: [
          prediction('ChIJ_food_place_1', ['restaurant', 'establishment']),
          prediction('ChIJ_hotel_place_1', ['lodging', 'establishment']),
        ],
      });
      const results = await service.autocomplete({
        q: 'casa',
        category: 'hotels',
      });
      expect(results.map((r) => r.placeId)).toEqual(['ChIJ_hotel_place_1']);
    });

    it('searches countries, regions and cities for an area, most important first', async () => {
      get.mockImplementation((_path: string, params: Record<string, string>) =>
        Promise.resolve({
          results:
            params.type === 'city'
              ? [
                  row({
                    place_id: 'c1',
                    name: 'Lisbon',
                    result_type: 'city',
                    rank: { importance: 0.8 },
                  }),
                ]
              : params.type === 'state'
                ? [
                    row({
                      place_id: 's1',
                      name: 'Lisbon District',
                      result_type: 'state',
                      rank: { importance: 0.5 },
                    }),
                    // The same place twice is listed once
                    row({
                      place_id: 'c1',
                      name: 'Lisbon',
                      result_type: 'city',
                    }),
                  ]
                : [],
        }),
      );
      const results = await service.autocomplete({ q: 'lisb', scope: 'area' });
      expect(
        get.mock.calls.map(([, p]) => (p as { type: string }).type),
      ).toEqual(['country', 'state', 'city']);
      expect(results.map((r) => [r.placeId, r.featureType])).toEqual([
        ['c1', 'place'],
        ['s1', 'region'],
      ]);
    });
  });

  describe('details', () => {
    it('looks up a Google place ID at Google, closing the session', async () => {
      googleGet.mockResolvedValue(googlePlace());
      await expect(
        service.details('ChIJ_tatte_harvard_sq', 'session-token-1'),
      ).resolves.toMatchObject({
        placeId: 'ChIJ_tatte_harvard_sq',
        name: 'Tatte Bakery & Cafe',
        city: 'Cambridge',
        countryCode: 'US',
        category: 'food',
      });
      expect(get).not.toHaveBeenCalled();
      const [path, fields, params] = googleGet.mock.calls[0];
      expect(path).toBe('/places/ChIJ_tatte_harvard_sq');
      expect(fields).toBe(
        'id,displayName,formattedAddress,addressComponents,location,types',
      );
      expect(params).toEqual({
        languageCode: 'en',
        sessionToken: 'session-token-1',
      });
    });

    it('is 404 for a place Google doesn’t know', async () => {
      googleGet.mockRejectedValue(new GooglePlaceNotFoundError());
      await expect(
        service.details('ChIJ_gone_place_123'),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    const feature = {
      properties: {
        place_id: 'x',
        name: 'Pastéis de Belém',
        lat: 38.69,
        lon: -9.2,
        datasource: { raw: { osm_type: 'n', osm_id: 398922337 } },
      },
    };

    it('looks up an OSM ID by type and ID', async () => {
      get.mockResolvedValue({ features: [feature] });
      await expect(service.details('n398922337')).resolves.toMatchObject({
        placeId: 'n398922337',
        name: 'Pastéis de Belém',
      });
      expect(get).toHaveBeenCalledWith('/v2/place-details', {
        osm_type: 'n',
        osm_id: '398922337',
        features: 'details',
        lang: 'en',
      });
    });

    it("looks up a Geoapify place_id by id and returns the place's OSM ID", async () => {
      get.mockResolvedValue({ features: [feature] });
      await expect(
        service.details('5146f35b0a1c2d3e4f'),
      ).resolves.toMatchObject({
        placeId: 'n398922337',
      });
      expect(get.mock.calls[0][1]).toMatchObject({ id: '5146f35b0a1c2d3e4f' });
    });

    it.each([
      ['no features', () => get.mockResolvedValue({ features: [] })],
      [
        'an invalid place_id',
        () => get.mockRejectedValue(new GeoapifyBadRequestError()),
      ],
    ])('is 404 for %s', async (_, arrange) => {
      arrange();
      await expect(
        service.details('5146f35b0a1c2d3e4f'),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('googleNames (LOC-8)', () => {
    it('asks for the name and address only, never the location', async () => {
      googleGet.mockResolvedValue(googlePlace({ location: undefined }));
      await expect(
        service.googleNames('ChIJ_tatte_harvard_sq'),
      ).resolves.toEqual({
        name: 'Tatte Bakery & Cafe',
        address: '1288 Massachusetts Ave, Cambridge, MA 02138, USA',
        city: 'Cambridge',
        region: null,
        countryCode: 'US',
        area: null,
      });
      expect(googleGet.mock.calls[0][1]).toBe(
        'id,displayName,formattedAddress,addressComponents',
      );
    });
  });

  describe('googleTextSearchIds (LOC-9)', () => {
    it("asks Text Search for IDs only and keeps Google's order", async () => {
      googlePost.mockResolvedValueOnce({
        places: [{ id: 'ChIJ_b' }, { id: 'ChIJ_a' }, { id: 'ChIJ_b' }],
      });
      await expect(service.googleTextSearchIds('tatte')).resolves.toEqual([
        'ChIJ_b',
        'ChIJ_a',
      ]);
      const [path, fields, body] = googlePost.mock.calls[0] as [
        string,
        string,
        Record<string, unknown>,
      ];
      expect(path).toBe('/places:searchText');
      // The free IDs-only tier: nothing but the ID
      expect(fields).toBe('places.id');
      expect(body).toEqual({
        textQuery: 'tatte',
        pageSize: 20,
        languageCode: 'en',
      });
    });

    it('biases to the search circle, capped at 50 km', async () => {
      googlePost.mockResolvedValue({});
      await expect(
        service.googleTextSearchIds('tatte', {
          latitude: 42.373612,
          longitude: -71.118888,
          radiusKm: 5,
        }),
      ).resolves.toEqual([]);
      await service.googleTextSearchIds('tatte', {
        latitude: 42.37,
        longitude: -71.11,
        radiusKm: 400,
      });
      const bodies = googlePost.mock.calls.map(
        ([, , body]) => body as { locationBias: unknown },
      );
      expect(bodies[0].locationBias).toEqual({
        circle: {
          center: { latitude: 42.3736, longitude: -71.1189 },
          radius: 5000,
        },
      });
      expect(bodies[1].locationBias).toMatchObject({
        circle: { radius: 50_000 },
      });
    });
  });

  describe('category', () => {
    const box = { west: -9.2, south: 38.69, east: -9.12, north: 38.73 };

    it("asks Nearby Search for the chip's Google types around the box, and keeps those inside it", async () => {
      googlePost.mockResolvedValue({
        places: [
          googlePlace({
            id: 'ChIJ_inside_box_1',
            location: { latitude: 38.7, longitude: -9.15 },
            types: ['restaurant'],
          }),
          googlePlace({
            id: 'ChIJ_outside_box_1',
            location: { latitude: 38.8, longitude: -9.15 },
          }),
        ],
      });
      const places = await service.category({ category: 'hotels', ...box });
      const [path, fields, body] = googlePost.mock.calls[0] as [
        string,
        string,
        {
          includedTypes: string[];
          maxResultCount: number;
          locationRestriction: {
            circle: { center: unknown; radius: number };
          };
        },
      ];
      expect(path).toBe('/places:searchNearby');
      expect(fields).toContain('places.displayName');
      expect(body.includedTypes).toContain('lodging');
      expect(body.maxResultCount).toBe(20);
      expect(body.locationRestriction.circle.center).toEqual({
        latitude: 38.71,
        longitude: -9.16,
      });
      expect(body.locationRestriction.circle.radius).toBeGreaterThan(3000);
      expect(body.locationRestriction.circle.radius).toBeLessThan(4500);
      expect(places).toEqual([
        expect.objectContaining({
          placeId: 'ChIJ_inside_box_1',
          category: 'hotels',
        }),
      ]);
    });

    it('caps the circle at 50 km for a zoomed-out map', async () => {
      googlePost.mockResolvedValue({});
      await service.category({
        category: 'food',
        west: -10,
        south: 36,
        east: -6,
        north: 42,
      });
      const body = googlePost.mock.calls[0][2] as {
        locationRestriction: { circle: { radius: number } };
      };
      expect(body.locationRestriction.circle.radius).toBe(50_000);
    });

    it('returns nothing for a box across the antimeridian', async () => {
      await expect(
        service.category({
          category: 'food',
          west: 170,
          south: 0,
          east: -170,
          north: 1,
        }),
      ).resolves.toEqual([]);
      expect(googlePost).not.toHaveBeenCalled();
    });
  });

  describe('geocode', () => {
    it('returns the first match with its kind and country', async () => {
      get.mockResolvedValue({
        results: [row({ result_type: 'country', country_code: 'pt' })],
      });
      await expect(service.geocode('Portugal')).resolves.toEqual({
        point: {
          latitude: 1,
          longitude: 2,
          featureType: 'country',
          countryCode: 'PT',
        },
      });
    });

    it('returns a null point when nothing matches', async () => {
      get.mockResolvedValue({ results: [] });
      await expect(service.geocode('zzzz')).resolves.toEqual({ point: null });
    });
  });
});

import { NotFoundException } from '@nestjs/common';
import {
  GeoapifyBadRequestError,
  type GeoapifyClient,
} from './geoapify.client';
import { PlacesService } from './places.service';

describe('PlacesService', () => {
  const get = jest.fn<Promise<unknown>, [string, Record<string, string>]>();
  const service = new PlacesService({ get } as unknown as GeoapifyClient);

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

  describe('autocomplete', () => {
    it('scopes a poi search to amenities around the viewport, at least 50 km out', async () => {
      get.mockResolvedValue({ results: [row({})] });
      await service.autocomplete({
        q: 'tivoli',
        west: 12.5,
        south: 55.6,
        east: 12.6,
        north: 55.7,
        latitude: 1,
        longitude: 1,
        radiusKm: 50,
      });
      expect(get).toHaveBeenCalledWith('/v1/geocode/autocomplete', {
        text: 'tivoli',
        type: 'amenity',
        limit: '20',
        lang: 'en',
        format: 'json',
        filter: 'circle:12.55,55.65,50000',
        bias: 'proximity:12.55,55.65',
      });
    });

    it('covers a wide viewport whole', async () => {
      get.mockResolvedValue({ results: [] });
      // About 650 km corner to corner
      await service.autocomplete({
        q: 'tivoli',
        west: 8,
        south: 54,
        east: 15,
        north: 58,
      });
      const filter = get.mock.calls[0][1].filter;
      const meters = Number(filter.split(',')[2]);
      expect(filter).toMatch(/^circle:11\.5,56,\d+$/);
      expect(meters).toBeGreaterThan(300_000);
      expect(meters).toBeLessThan(350_000);
    });

    it('drops transit stops and bike docks, and shows at most 8', async () => {
      get.mockResolvedValue({
        results: [
          row({ place_id: 'stop', category: 'public_transport.bus' }),
          row({ place_id: 'dock', category: 'rental.bicycle' }),
          row({ place_id: 'park', name: 'Fenway Park' }),
          ...Array.from({ length: 10 }, (_, i) =>
            row({ place_id: `p${i}`, category: 'catering.restaurant' }),
          ),
        ],
      });
      const results = await service.autocomplete({
        q: 'fenway',
        latitude: 42.36,
        longitude: -71.06,
        radiusKm: 60,
      });
      expect(results).toHaveLength(8);
      expect(results[0].placeId).toBe('park');
      expect(results.map((r) => r.placeId)).not.toContain('stop');
      expect(results.map((r) => r.placeId)).not.toContain('dock');
    });

    it('uses a circle when there is no viewport', async () => {
      get.mockResolvedValue({ results: [] });
      await service.autocomplete({
        q: 'pena',
        latitude: 38.7223,
        longitude: -9.1393,
        radiusKm: 60,
      });
      expect(get.mock.calls[0][1]).toMatchObject({
        filter: 'circle:-9.1393,38.7223,60000',
        bias: 'proximity:-9.1393,38.7223',
      });
    });

    it('uses the country when that is all there is', async () => {
      get.mockResolvedValue({ results: [] });
      await service.autocomplete({ q: 'pena', countryCode: 'PT' });
      expect(get.mock.calls[0][1]).toMatchObject({ filter: 'countrycode:pt' });
      expect(get.mock.calls[0][1]).not.toHaveProperty('bias');
    });

    it('skips a viewport that crosses the antimeridian', async () => {
      get.mockResolvedValue({ results: [] });
      await service.autocomplete({
        q: 'fiji',
        west: 170,
        south: -20,
        east: -170,
        north: -10,
      });
      expect(get.mock.calls[0][1]).not.toHaveProperty('filter');
    });

    it("keeps only the chip's category", async () => {
      get.mockResolvedValue({
        results: [
          row({ place_id: 'a1', category: 'catering.restaurant' }),
          row({ place_id: 'b2', category: 'accommodation.hotel' }),
        ],
      });
      const results = await service.autocomplete({
        q: 'casa',
        category: 'hotels',
        latitude: 1,
        longitude: 2,
        radiusKm: 10,
      });
      expect(get.mock.calls[0][1]).toMatchObject({ limit: '20' });
      expect(results.map((r) => r.placeId)).toEqual(['b2']);
    });

    it('searches countries, regions and cities for an area, most important first', async () => {
      get.mockImplementation((_path: string, params: { type: string }) =>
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
      await expect(service.details('5146f35b')).resolves.toMatchObject({
        placeId: 'n398922337',
      });
      expect(get.mock.calls[0][1]).toMatchObject({ id: '5146f35b' });
    });

    it.each([
      ['no features', () => get.mockResolvedValue({ features: [] })],
      [
        'an invalid place_id',
        () => get.mockRejectedValue(new GeoapifyBadRequestError()),
      ],
    ])('is 404 for %s', async (_, arrange) => {
      arrange();
      await expect(service.details('5146f35b')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('category', () => {
    it('asks for named places in the box and gives them the chip category', async () => {
      get.mockResolvedValue({
        features: [
          {
            properties: {
              place_id: 'p',
              name: 'Casa',
              lat: 1,
              lon: 2,
              categories: ['catering.restaurant'],
              datasource: { raw: { osm_type: 'n', osm_id: 1 } },
            },
          },
        ],
      });
      const places = await service.category({
        category: 'hotels',
        west: -9.2,
        south: 38.69,
        east: -9.12,
        north: 38.73,
      });
      expect(get).toHaveBeenCalledWith(
        '/v2/places',
        expect.objectContaining({
          conditions: 'named',
          filter: 'rect:-9.2,38.69,-9.12,38.73',
          limit: '25',
          categories: expect.stringContaining('accommodation.hotel') as string,
        }),
      );
      expect(places).toEqual([
        expect.objectContaining({ placeId: 'n1', category: 'hotels' }),
      ]);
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
      expect(get).not.toHaveBeenCalled();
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

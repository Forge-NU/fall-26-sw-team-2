import { ServiceUnavailableException } from '@nestjs/common';
import { GooglePlaceNotFoundError } from '../places/google-places.client';
import type { PlacesService } from '../places/places.service';
import {
  GooglePlaceNamesService,
  MAX_LIVE_NAMES,
  UNAVAILABLE_PLACE,
  collectGoogleLocations,
} from './google-names';

const googleLocation = (id: string, over: Record<string, unknown> = {}) => ({
  id: `row-${id}`,
  provider: 'google',
  providerPlaceId: id,
  name: 'Place',
  address: null,
  city: null,
  region: null,
  countryCode: null,
  area: null,
  latitude: 1,
  longitude: 2,
  ...over,
});

const names = (id: string) => ({
  name: `Name of ${id}`,
  address: `Address of ${id}`,
  city: 'Boston',
  region: 'Massachusetts',
  countryCode: 'US',
  area: 'Back Bay',
});

describe('GooglePlaceNamesService', () => {
  const googleNames = jest.fn<Promise<unknown>, [string]>();
  const service = new GooglePlaceNamesService({
    googleNames,
  } as unknown as PlacesService);

  beforeEach(() => {
    googleNames.mockReset();
    googleNames.mockImplementation((id) => Promise.resolve(names(id)));
  });

  it('fills every Google place in a nested response, one call per distinct place', async () => {
    const body = {
      items: [
        { post: { location: googleLocation('ChIJ_a') } },
        { post: { location: googleLocation('ChIJ_a') } },
        { post: { location: googleLocation('ChIJ_b') } },
        {
          post: {
            location: {
              ...googleLocation('n123'),
              provider: 'geoapify',
              name: 'Geoapify place',
            },
          },
        },
        { post: { location: null, createdAt: new Date() } },
      ],
    };
    await service.fill(body);
    expect(googleNames).toHaveBeenCalledTimes(2);
    expect(body.items[0].post.location).toMatchObject(names('ChIJ_a'));
    expect(body.items[1].post.location).toMatchObject(names('ChIJ_a'));
    expect(body.items[2].post.location).toMatchObject(names('ChIJ_b'));
    expect(body.items[3].post.location!.name).toBe('Geoapify place');
  });

  it('keeps the response working with "Place" when Google fails or the cap is hit', async () => {
    googleNames.mockRejectedValue(
      new ServiceUnavailableException('Place search is unavailable'),
    );
    const body = [googleLocation('ChIJ_a')];
    await expect(service.fill(body)).resolves.toBe(body);
    expect(body[0].name).toBe('Place');
  });

  it('shows "Place no longer available" for a place Google removed, without calling Google', async () => {
    const body = [googleLocation('ChIJ_gone', { unavailable: true })];
    await service.fill(body);
    expect(googleNames).not.toHaveBeenCalled();
    expect(body[0].name).toBe(UNAVAILABLE_PLACE);
  });

  it('falls back quietly for a place Google just removed', async () => {
    googleNames.mockRejectedValue(new GooglePlaceNotFoundError());
    const body = [googleLocation('ChIJ_x')];
    await service.fill(body);
    expect(body[0].name).toBe('Place');
  });

  it(`names at most ${MAX_LIVE_NAMES} places per response`, async () => {
    const body = Array.from({ length: MAX_LIVE_NAMES + 10 }, (_, i) =>
      googleLocation(`ChIJ_${i}`),
    );
    await service.fill(body);
    expect(googleNames).toHaveBeenCalledTimes(MAX_LIVE_NAMES);
    expect(body[0].name).toBe('Name of ChIJ_0');
    expect(body[MAX_LIVE_NAMES].name).toBe('Place');
  });

  it('leaves a response without Google places alone', async () => {
    const body = { ok: true, list: [1, 2, 3], nothing: null };
    await expect(service.fill(body)).resolves.toEqual(body);
    expect(googleNames).not.toHaveBeenCalled();
  });
});

describe('collectGoogleLocations', () => {
  it('handles primitives, null and shared references', () => {
    const shared = googleLocation('ChIJ_s');
    expect(collectGoogleLocations(null)).toEqual([]);
    expect(collectGoogleLocations('text')).toEqual([]);
    expect(collectGoogleLocations({ a: shared, b: shared })).toHaveLength(1);
  });
});

import { INestApplication, ServiceUnavailableException } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { User } from '../src/generated/prisma/client';
import { PrismaService } from '../src/prisma/prisma.service';
import { GeoapifyBadRequestError } from '../src/places/geoapify.client';
import {
  createTestApp,
  createTestUser,
  defaultGeoapify,
  geoapifyFeature,
  geoapifyMock,
  googleMock,
  resetGoogleMock,
} from './utils/test-app';

describe('Locations (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let user: User;
  // A random OSM node ID per run, so reruns don't find an earlier row
  let osmId: string;

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    user = await createTestUser(prisma, 'locator');
    osmId = `n${Date.now()}${Math.floor(Math.random() * 1000)}`;
  });

  afterEach(() => {
    geoapifyMock.get.mockReset();
    geoapifyMock.get.mockImplementation(defaultGeoapify);
    resetGoogleMock();
  });

  afterAll(async () => {
    await prisma.location.deleteMany({
      where: {
        OR: [
          { providerPlaceId: { startsWith: osmId } },
          { providerPlaceId: { startsWith: `ChIJ_${osmId}` } },
        ],
      },
    });
    await prisma.user.delete({ where: { id: user.id } });
    await app.close();
  });

  const as = (u: User) => ({ 'x-test-user': u.id });
  const place = (placeId = osmId) => ({ kind: 'place', placeId });
  const resolve = (body: object) =>
    request(app.getHttpServer())
      .post('/api/locations/resolve')
      .set(as(user))
      .send(body);
  const idOf = (res: request.Response) =>
    (res.body as { location: { id: string } }).location.id;

  // Geoapify's details for an autocomplete place_id: the OSM ID and name
  // come from here, not from the app
  const answerDetails = (id: string, name = 'Pastéis de Belém') =>
    geoapifyMock.get.mockImplementation((path, params) =>
      path === '/v2/place-details'
        ? Promise.resolve({
            features: [geoapifyFeature({ osmId: id, name })],
          })
        : defaultGeoapify(path, params),
    );

  it('rejects an unauthenticated resolve with 401', async () => {
    await request(app.getHttpServer())
      .post('/api/locations/resolve')
      .send(place())
      .expect(401);
  });

  it("stores what Geoapify returns, under the place's OSM ID", async () => {
    answerDetails(osmId);
    const res = await resolve(place('5146f35bcf6b23294059c80caf7f')).expect(
      200,
    );
    expect(res.body).toMatchObject({
      kind: 'place',
      location: {
        provider: 'geoapify',
        providerPlaceId: osmId,
        name: 'Pastéis de Belém',
        latitude: 38.697464,
        countryCode: 'PT',
        // Mapped from catering.restaurant
        category: 'food',
      },
    });
    expect(geoapifyMock.get).toHaveBeenCalledWith('/v2/place-details', {
      id: '5146f35bcf6b23294059c80caf7f',
      features: 'details',
      lang: 'en',
    });
  });

  it("stores a Google place under provider 'google' and its place ID (LOC-6)", async () => {
    const googleId = `ChIJ_${osmId}_tatte`;
    const res = await resolve(place(googleId)).expect(200);
    expect(res.body).toMatchObject({
      kind: 'place',
      location: {
        provider: 'google',
        providerPlaceId: googleId,
        latitude: 42.3726,
        category: 'food',
      },
    });
    expect(geoapifyMock.get).not.toHaveBeenCalled();
    // LOC-7: only the ID, coordinates, fetch time and category are stored
    const stored = await prisma.location.findUniqueOrThrow({
      where: { id: idOf(res) },
    });
    expect(stored).toMatchObject({
      name: null,
      address: null,
      city: null,
      region: null,
      countryCode: null,
      area: null,
      category: 'food',
    });
    expect(stored.coordinatesFetchedAt).not.toBeNull();
    expect(googleMock.get.mock.calls[0][1]).toBe('id,location,types');

    // LOC-8: the name in the response is Google's, fetched live
    expect(res.body).toMatchObject({
      location: {
        name: `Place ${googleId}`,
        address: '1288 Massachusetts Ave, Cambridge, MA 02138, USA',
        area: 'Harvard Square',
      },
    });

    // Already on Yuji: the same row, without looking the place up again
    // (only the live name is fetched)
    googleMock.get.mockClear();
    const again = await resolve(place(googleId)).expect(200);
    expect(idOf(again)).toBe(idOf(res));
    expect(googleMock.get.mock.calls.map(([, fields]) => fields)).toEqual([
      'id,displayName,formattedAddress,addressComponents',
    ]);
  });

  it('still answers with "Place" when Google can\'t name it (LOC-8)', async () => {
    const googleId = `ChIJ_${osmId}_noname`;
    await resolve(place(googleId)).expect(200);
    googleMock.get.mockRejectedValue(
      new ServiceUnavailableException('Place search is unavailable'),
    );
    const res = await resolve(place(googleId)).expect(200);
    expect(res.body).toMatchObject({ location: { name: 'Place' } });
  });

  it('is a 404 for a Google place ID Google does not know', async () => {
    await resolve(place(`EiQ_${osmId}_missing`)).expect(404);
  });

  it('gives two picks of the same place one row, whichever ID the app sent', async () => {
    answerDetails(osmId);
    const fromAutocomplete = await resolve(
      place('5146f35bcf6b23294059c80caf7f'),
    ).expect(200);
    const fromMap = await resolve(place(osmId)).expect(200);
    expect(idOf(fromMap)).toBe(idOf(fromAutocomplete));
    expect(
      await prisma.location.count({ where: { providerPlaceId: osmId } }),
    ).toBe(1);
  });

  it('answers a place already on Yuji without calling Geoapify', async () => {
    await resolve(place()).expect(200);
    geoapifyMock.get.mockClear();
    await resolve(place()).expect(200);
    expect(geoapifyMock.get).not.toHaveBeenCalled();
  });

  it("rejects a name or point from the app (they're looked up)", async () => {
    await resolve({ ...place(), name: 'Fake name' }).expect(400);
    await resolve({ ...place(), latitude: 1, longitude: 1 }).expect(400);
  });

  it('is a 404 for a place Geoapify does not know', async () => {
    // Place details has no feature for an unknown OSM ID
    geoapifyMock.get.mockResolvedValue({ features: [] });
    await resolve(place(`${osmId}9`)).expect(404);
    // Geoapify says "Invalid Place ID" for a place_id it can't read
    geoapifyMock.get.mockRejectedValue(new GeoapifyBadRequestError());
    await resolve(place('5146f35bcf6b23294059c80caf7f')).expect(404);
  });

  it('is a 503 when place search is unavailable', async () => {
    geoapifyMock.get.mockRejectedValue(
      new ServiceUnavailableException('Place search is unavailable'),
    );
    await resolve(place(`${osmId}8`)).expect(503);
  });

  it('sets a category on the first resolve and never changes it (MAP-2)', async () => {
    const id = `${osmId}7`;
    const first = await resolve({ ...place(id), category: 'sightseeing' });
    expect(first.status).toBe(200);
    expect(first.body).toMatchObject({ location: { category: 'sightseeing' } });
    const second = await resolve({ ...place(id), category: 'hotels' });
    expect(second.body).toMatchObject({
      location: { category: 'sightseeing' },
    });

    // Only the four categories, and a custom name has no row to put one on
    await resolve({ ...place(), category: 'nightlife' }).expect(400);
    await resolve({
      kind: 'custom',
      name: 'Tia Rosa',
      category: 'food',
    }).expect(400);
  });

  it('resolves a custom location without storing a row', async () => {
    await request(app.getHttpServer())
      .post('/api/locations/resolve')
      .set(as(user))
      .send({ kind: 'custom', name: "Tia Rosa's kitchen" })
      .expect(200, { kind: 'custom', name: "Tia Rosa's kitchen" });
  });

  it('rejects an invalid body with 400', async () => {
    await request(app.getHttpServer())
      .post('/api/locations/resolve')
      .set(as(user))
      .send({ kind: 'google', name: 'x' })
      .expect(400);
  });

  // #87: the controller once hardcoded 'api/locations' on top of the global prefix
  it('is not served under the doubled /api/api prefix', async () => {
    await request(app.getHttpServer())
      .post('/api/api/locations/resolve')
      .set(as(user))
      .send(place())
      .expect(404);
  });
});

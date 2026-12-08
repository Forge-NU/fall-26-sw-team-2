import {
  BadGatewayException,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { GeoapifyBadRequestError, GeoapifyClient } from './geoapify.client';

describe('GeoapifyClient', () => {
  const fetchMock = jest.fn<Promise<unknown>, [string, RequestInit?]>();
  const originalFetch = global.fetch;
  const originalKey = process.env.GEOAPIFY_API_KEY;

  beforeAll(() => {
    global.fetch = fetchMock as unknown as typeof fetch;
  });
  afterAll(() => {
    global.fetch = originalFetch;
    process.env.GEOAPIFY_API_KEY = originalKey;
  });
  beforeEach(() => {
    fetchMock.mockReset();
    process.env.GEOAPIFY_API_KEY = 'test-key';
  });

  const ok = (body: unknown) => ({ ok: true, status: 200, json: () => body });

  it('adds the key and caches a response by path and params', async () => {
    const client = new GeoapifyClient();
    fetchMock.mockResolvedValue(ok({ results: [] }));

    await client.get('/v1/geocode/search', { text: 'Lisbon', limit: '1' });
    await client.get('/v1/geocode/search', { limit: '1', text: 'Lisbon' });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const url = new URL(fetchMock.mock.calls[0][0]);
    expect(url.pathname).toBe('/v1/geocode/search');
    expect(url.searchParams.get('apiKey')).toBe('test-key');
    expect(url.searchParams.get('text')).toBe('Lisbon');
  });

  it('is unavailable without a key, and never calls Geoapify', async () => {
    delete process.env.GEOAPIFY_API_KEY;
    await expect(
      new GeoapifyClient().get('/v2/places', {}),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    [401, ServiceUnavailableException],
    [429, ServiceUnavailableException],
    [400, GeoapifyBadRequestError],
    [500, BadGatewayException],
  ])('maps a %i to %p and caches nothing', async (status, error) => {
    const client = new GeoapifyClient();
    fetchMock.mockResolvedValue({ ok: false, status, json: () => ({}) });
    await expect(client.get('/v2/places', { a: '1' })).rejects.toBeInstanceOf(
      error,
    );
    await expect(client.get('/v2/places', { a: '1' })).rejects.toBeInstanceOf(
      error,
    );
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('is a bad gateway when the request fails', async () => {
    fetchMock.mockRejectedValue(new Error('timeout'));
    await expect(
      new GeoapifyClient().get('/v2/places', {}),
    ).rejects.toBeInstanceOf(BadGatewayException);
  });

  describe('daily limit', () => {
    const originalLimit = process.env.GEOAPIFY_DAILY_LIMIT;

    beforeEach(() => {
      jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate'] });
      jest.setSystemTime(new Date('2026-12-10T23:59:00Z'));
      process.env.GEOAPIFY_DAILY_LIMIT = '2';
      fetchMock.mockResolvedValue(ok({ results: [] }));
    });
    afterEach(() => {
      jest.useRealTimers();
      jest.restoreAllMocks();
      if (originalLimit === undefined) delete process.env.GEOAPIFY_DAILY_LIMIT;
      else process.env.GEOAPIFY_DAILY_LIMIT = originalLimit;
    });

    it('is unavailable past the limit, without calling Geoapify, until the next UTC day', async () => {
      const warn = jest
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      const client = new GeoapifyClient();
      await client.get('/v2/places', { a: '1' });
      await client.get('/v2/places', { a: '2' });
      // Cached: free, so it doesn't count
      await client.get('/v2/places', { a: '1' });

      await expect(client.get('/v2/places', { a: '3' })).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
      await expect(client.get('/v2/places', { a: '4' })).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
      expect(fetchMock).toHaveBeenCalledTimes(2);
      // Warned once for the day, not per request
      expect(warn).toHaveBeenCalledTimes(1);

      jest.setSystemTime(new Date('2026-12-11T00:00:01Z'));
      await client.get('/v2/places', { a: '3' });
      expect(fetchMock).toHaveBeenCalledTimes(3);
    });

    it('defaults to 2500 when the env var is blank or invalid', async () => {
      process.env.GEOAPIFY_DAILY_LIMIT = '';
      const client = new GeoapifyClient();
      for (let i = 0; i < 3; i++) {
        await client.get('/v2/places', { a: String(i) });
      }
      expect(fetchMock).toHaveBeenCalledTimes(3);
    });
  });
});

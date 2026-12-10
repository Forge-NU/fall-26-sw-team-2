import {
  BadGatewayException,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  GooglePlaceNotFoundError,
  GooglePlacesBadRequestError,
  GooglePlacesClient,
} from './google-places.client';

describe('GooglePlacesClient', () => {
  const fetchMock = jest.fn<Promise<unknown>, [string, RequestInit?]>();
  const originalFetch = global.fetch;
  const originalKey = process.env.GOOGLE_PLACES_API_KEY;
  const originalLimit = process.env.GOOGLE_PLACES_DAILY_LIMIT;

  beforeAll(() => {
    global.fetch = fetchMock as unknown as typeof fetch;
  });
  afterAll(() => {
    global.fetch = originalFetch;
    process.env.GOOGLE_PLACES_API_KEY = originalKey;
    process.env.GOOGLE_PLACES_DAILY_LIMIT = originalLimit;
  });
  beforeEach(() => {
    fetchMock.mockReset();
    process.env.GOOGLE_PLACES_API_KEY = 'test-google-key';
    delete process.env.GOOGLE_PLACES_DAILY_LIMIT;
  });

  const ok = (body: unknown) => ({ ok: true, status: 200, json: () => body });
  const headersOf = (call: number) =>
    fetchMock.mock.calls[call][1]?.headers as Record<string, string>;

  it('sends the key and field mask as headers, never in the URL', async () => {
    fetchMock.mockResolvedValue(ok({ id: 'x' }));
    await new GooglePlacesClient().get('/places/ChIJabc', 'id,location', {
      languageCode: 'en',
    });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(
      'https://places.googleapis.com/v1/places/ChIJabc?languageCode=en',
    );
    expect(url).not.toContain('test-google-key');
    expect(init?.method).toBe('GET');
    expect(headersOf(0)).toMatchObject({
      'X-Goog-Api-Key': 'test-google-key',
      'X-Goog-FieldMask': 'id,location',
    });
  });

  it('POSTs a JSON body', async () => {
    fetchMock.mockResolvedValue(ok({ suggestions: [] }));
    await new GooglePlacesClient().post('/places:autocomplete', 'suggestions', {
      input: 'tatte',
    });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://places.googleapis.com/v1/places:autocomplete');
    expect(init?.method).toBe('POST');
    expect(JSON.parse(init?.body as string)).toEqual({ input: 'tatte' });
  });

  it('caches nothing: the same call twice goes to Google twice', async () => {
    const client = new GooglePlacesClient();
    fetchMock.mockResolvedValue(ok({ id: 'x' }));
    await client.get('/places/ChIJabc', 'id');
    await client.get('/places/ChIJabc', 'id');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('is unavailable without a key, and never calls Google', async () => {
    delete process.env.GOOGLE_PLACES_API_KEY;
    await expect(
      new GooglePlacesClient().get('/places/ChIJabc', 'id'),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    [401, ServiceUnavailableException],
    [403, ServiceUnavailableException],
    [429, ServiceUnavailableException],
    [404, GooglePlaceNotFoundError],
    [400, GooglePlacesBadRequestError],
    [500, BadGatewayException],
  ])('maps a %i to %p', async (status, error) => {
    fetchMock.mockResolvedValue({ ok: false, status, json: () => ({}) });
    await expect(
      new GooglePlacesClient().get('/places/ChIJabc', 'id'),
    ).rejects.toBeInstanceOf(error);
  });

  it('is a 502 when Google times out', async () => {
    fetchMock.mockRejectedValue(
      Object.assign(new Error('t'), { name: 'TimeoutError' }),
    );
    await expect(
      new GooglePlacesClient().post('/places:autocomplete', 'x', {}),
    ).rejects.toBeInstanceOf(BadGatewayException);
  });

  it('never logs the key, the place ID or the query string', async () => {
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    fetchMock.mockResolvedValue({ ok: false, status: 403, json: () => ({}) });
    await expect(
      new GooglePlacesClient().get('/places/ChIJsecretish', 'id', {
        sessionToken: 'tok-123456',
      }),
    ).rejects.toThrow();
    const logged = warn.mock.calls.flat().join(' ');
    expect(logged).toContain('403');
    expect(logged).not.toContain('test-google-key');
    expect(logged).not.toContain('ChIJsecretish');
    expect(logged).not.toContain('tok-123456');
    warn.mockRestore();
  });

  it('stops at the daily limit with a 503, and starts again the next UTC day', async () => {
    process.env.GOOGLE_PLACES_DAILY_LIMIT = '2';
    jest.useFakeTimers({ now: new Date('2026-12-09T23:59:00Z') });
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    try {
      const client = new GooglePlacesClient();
      fetchMock.mockResolvedValue(ok({}));
      await client.get('/places/a', 'id');
      await client.get('/places/b', 'id');
      await expect(client.get('/places/c', 'id')).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
      await expect(client.get('/places/d', 'id')).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
      expect(fetchMock).toHaveBeenCalledTimes(2);
      // Warned once, not on every refused request
      expect(warn).toHaveBeenCalledTimes(1);

      jest.setSystemTime(new Date('2026-12-10T00:01:00Z'));
      await client.get('/places/e', 'id');
      expect(fetchMock).toHaveBeenCalledTimes(3);
    } finally {
      jest.useRealTimers();
      warn.mockRestore();
    }
  });
});

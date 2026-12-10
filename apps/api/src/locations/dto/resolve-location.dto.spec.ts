import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ResolveLocationDto } from './resolve-location.dto';

// Same options as the global ValidationPipe in main.ts
async function errorsFor(body: Record<string, unknown>) {
  const dto = plainToInstance(ResolveLocationDto, body);
  const errors = await validate(dto, {
    whitelist: true,
    forbidNonWhitelisted: true,
  });
  return { dto, fields: errors.map((e) => e.property) };
}

const place = { kind: 'place', placeId: 'n398922337' };

describe('ResolveLocationDto', () => {
  it.each([
    'n398922337',
    'w314752241',
    'r6476337',
    '5146f35bcf6b23294059c80caf7f32d64b40f00102f901f1bcc21200000000c0',
    // Google place IDs (LOC-6 #261)
    'ChIJN1t_tDeuEmsRUsoyG83frY4',
    'EiQxMjMgTWFpbiBTdCwgQm9zdG9u',
  ])('accepts a place with placeId %p', async (placeId) => {
    await expect(errorsFor({ ...place, placeId })).resolves.toMatchObject({
      fields: [],
    });
  });

  it('accepts a place with a Google session token', async () => {
    const { fields } = await errorsFor({
      ...place,
      sessionToken: 'b1946ac9-2492-4a6b-9e1f-4e9c5a5f0b1d',
    });
    expect(fields).toEqual([]);
  });

  it('rejects a session token with a pin', async () => {
    const { fields } = await errorsFor({
      kind: 'pin',
      name: 'Cove',
      latitude: 1,
      longitude: 2,
      sessionToken: 'b1946ac9-2492-4a6b-9e1f-4e9c5a5f0b1d',
    });
    expect(fields.length).toBeGreaterThan(0);
  });

  it('accepts a place with a category', async () => {
    const { fields } = await errorsFor({ ...place, category: 'food' });
    expect(fields).toEqual([]);
  });

  it.each([
    '',
    'x123',
    'n12a',
    'abc',
    'a'.repeat(301),
    'ChIJ with spaces in it',
    '../../v1/geocode',
  ])('rejects placeId %p', async (placeId) => {
    const { fields } = await errorsFor({ ...place, placeId });
    expect(fields).toContain('placeId');
  });

  it('rejects a place without placeId', async () => {
    const { fields } = await errorsFor({ kind: 'place' });
    expect(fields).toContain('placeId');
  });

  // LOC-4: the API looks these up; the app can't set them
  it.each([
    ['name', 'Pastéis de Belém'],
    ['latitude', 38.69],
    ['longitude', -9.2],
  ])('rejects %s sent with a place', async (field, value) => {
    const { fields } = await errorsFor({ ...place, [field]: value });
    expect(fields).toContain('kind');
  });

  it.each(['address', 'city', 'countryCode', 'mapboxId'])(
    'rejects %s, which no kind takes',
    async (field) => {
      const { fields } = await errorsFor({ ...place, [field]: 'x' });
      expect(fields).toContain(field);
    },
  );

  it('rejects the old Mapbox kind', async () => {
    const { fields } = await errorsFor({
      kind: 'mapbox',
      placeId: 'n398922337',
    });
    expect(fields).toContain('kind');
  });

  it('accepts a custom location and trims its name', async () => {
    const { dto, fields } = await errorsFor({
      kind: 'custom',
      name: "  Tia Rosa's kitchen  ",
    });

    expect(fields).toEqual([]);
    expect(dto.name).toBe("Tia Rosa's kitchen");
  });

  it('rejects an unknown kind', async () => {
    const { fields } = await errorsFor({ kind: 'google', name: 'x' });
    expect(fields).toContain('kind');
  });

  it.each(['', '   '])('rejects an empty name (%p)', async (name) => {
    const { fields } = await errorsFor({ kind: 'custom', name });
    expect(fields).toContain('name');
  });

  it('rejects a custom name over 100 characters', async () => {
    const { fields } = await errorsFor({
      kind: 'custom',
      name: 'a'.repeat(101),
    });
    expect(fields).toContain('name');
  });

  it('accepts a custom name of exactly 100 characters', async () => {
    const { fields } = await errorsFor({
      kind: 'custom',
      name: 'a'.repeat(100),
    });
    expect(fields).toEqual([]);
  });

  // Postgres VARCHAR(100) counts code points; '❤️' is two (U+2764 U+FE0F)
  it('counts a custom name in code points, like Postgres', async () => {
    const hearts = await errorsFor({ kind: 'custom', name: '❤️'.repeat(60) });
    expect(hearts.fields).toContain('name');

    const emoji = await errorsFor({ kind: 'custom', name: '😀'.repeat(100) });
    expect(emoji.fields).toEqual([]);
  });

  it('rejects a point sent with a custom location', async () => {
    const { fields } = await errorsFor({
      kind: 'custom',
      name: "Tia Rosa's kitchen",
      latitude: 38.7,
    });
    expect(fields).toContain('kind');
  });

  it('rejects unknown fields', async () => {
    const { fields } = await errorsFor({ ...place, rating: 5 });
    expect(fields).toContain('rating');
  });

  describe('pin', () => {
    const pin = {
      kind: 'pin',
      name: 'Secret beach',
      latitude: 38.68,
      longitude: -9.32,
    };

    it('accepts a name and a point, and trims the name', async () => {
      const { dto, fields } = await errorsFor({
        ...pin,
        name: '  Secret beach  ',
      });
      expect(fields).toEqual([]);
      expect(dto.name).toBe('Secret beach');
    });

    it.each(['latitude', 'longitude'])(
      'rejects a pin without %s',
      async (field) => {
        const body: Record<string, unknown> = { ...pin };
        delete body[field];
        const { fields } = await errorsFor(body);
        expect(fields).toContain(field);
      },
    );

    it.each([
      ['latitude', 90.1],
      ['longitude', -180.1],
      ['latitude', '38.68'],
    ])('rejects %s = %p', async (field, value) => {
      const { fields } = await errorsFor({ ...pin, [field]: value });
      expect(fields).toContain(field);
    });

    it.each(['', '   '])('rejects an empty name (%p)', async (name) => {
      const { fields } = await errorsFor({ ...pin, name });
      expect(fields).toContain('name');
    });

    // The same rule as a custom name
    it('caps the name at 100 code points', async () => {
      const ok = await errorsFor({ ...pin, name: 'a'.repeat(100) });
      expect(ok.fields).toEqual([]);

      const long = await errorsFor({ ...pin, name: 'a'.repeat(101) });
      expect(long.fields).toContain('name');

      const hearts = await errorsFor({ ...pin, name: '❤️'.repeat(60) });
      expect(hearts.fields).toContain('name');
    });

    it('rejects a placeId sent with a pin', async () => {
      const { fields } = await errorsFor({ ...pin, placeId: 'n398922337' });
      expect(fields).toContain('kind');
    });
  });
});

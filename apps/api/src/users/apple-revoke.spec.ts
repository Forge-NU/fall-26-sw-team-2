import { generateKeyPairSync, verify } from 'node:crypto';
import {
  appleClientSecret,
  appleRevokeConfig,
  isAppleProvider,
  revokeAppleSignIn,
  type AppleRevokeConfig,
} from './apple-revoke';

// A throwaway P-256 key, the same kind as Apple's .p8 keys
const { privateKey, publicKey } = generateKeyPairSync('ec', {
  namedCurve: 'P-256',
});
const config: AppleRevokeConfig = {
  teamId: 'TEAM123',
  keyId: 'KEY123',
  privateKey: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
  clientId: 'com.forgenu.yuji',
};

const idToken = (sub: string) =>
  `h.${Buffer.from(JSON.stringify({ sub })).toString('base64url')}.s`;

type Call = { url: string; fields: Record<string, string> };

function fakeApple(
  responses: Array<{ status: number; body?: unknown } | Error>,
) {
  const calls: Call[] = [];
  const fetchFn = jest.fn((url: string, init?: RequestInit) => {
    calls.push({
      url,
      fields: Object.fromEntries(
        new URLSearchParams(typeof init?.body === 'string' ? init.body : ''),
      ),
    });
    const next = responses.shift();
    if (!next || next instanceof Error)
      return Promise.reject(next ?? new Error('no response'));
    return Promise.resolve(
      new Response(JSON.stringify(next.body ?? {}), { status: next.status }),
    );
  });
  return { fetchFn: fetchFn as unknown as typeof fetch, calls };
}

describe('appleRevokeConfig', () => {
  it('is off until the team id, key id and key are all set', () => {
    expect(appleRevokeConfig({})).toBeNull();
    expect(
      appleRevokeConfig({ APPLE_TEAM_ID: 'T', APPLE_SIGN_IN_KEY_ID: 'K' }),
    ).toBeNull();
  });

  it('reads the key with escaped newlines and defaults the client id to the bundle id', () => {
    expect(
      appleRevokeConfig({
        APPLE_TEAM_ID: ' T ',
        APPLE_SIGN_IN_KEY_ID: 'K',
        APPLE_SIGN_IN_PRIVATE_KEY: 'line1\\nline2',
      }),
    ).toEqual({
      teamId: 'T',
      keyId: 'K',
      privateKey: 'line1\nline2',
      clientId: 'com.forgenu.yuji',
    });
  });
});

describe('appleClientSecret', () => {
  it('is an ES256 JWT for Apple, valid for five minutes, that verifies with the key', () => {
    const now = new Date('2026-12-09T12:00:00Z');
    const [header, payload, signature] = appleClientSecret(config, now).split(
      '.',
    );
    const decode = (part: string): unknown =>
      JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));

    expect(decode(header)).toEqual({ alg: 'ES256', kid: 'KEY123', typ: 'JWT' });
    const iat = now.getTime() / 1000;
    expect(decode(payload)).toEqual({
      iss: 'TEAM123',
      iat,
      exp: iat + 300,
      aud: 'https://appleid.apple.com',
      sub: 'com.forgenu.yuji',
    });
    expect(
      verify(
        'sha256',
        Buffer.from(`${header}.${payload}`),
        { key: publicKey, dsaEncoding: 'ieee-p1363' },
        Buffer.from(signature, 'base64url'),
      ),
    ).toBe(true);
  });
});

describe('revokeAppleSignIn', () => {
  const run = (fetchFn: typeof fetch, appleUserIds = ['apple-sub']) =>
    revokeAppleSignIn({
      authorizationCode: 'code-1',
      appleUserIds,
      config,
      fetchFn,
    });

  it('trades the code for a refresh token and revokes it', async () => {
    const { fetchFn, calls } = fakeApple([
      {
        status: 200,
        body: { refresh_token: 'refresh-1', id_token: idToken('apple-sub') },
      },
      { status: 200 },
    ]);

    await expect(run(fetchFn)).resolves.toBe('revoked');
    expect(calls[0].url).toBe('https://appleid.apple.com/auth/token');
    expect(calls[0].fields).toMatchObject({
      client_id: 'com.forgenu.yuji',
      code: 'code-1',
      grant_type: 'authorization_code',
    });
    expect(calls[1].url).toBe('https://appleid.apple.com/auth/revoke');
    expect(calls[1].fields).toMatchObject({
      token: 'refresh-1',
      token_type_hint: 'refresh_token',
    });
    expect(calls[1].fields.client_secret).toBe(calls[0].fields.client_secret);
  });

  it('falls back to the access token when Apple sends no refresh token', async () => {
    const { fetchFn, calls } = fakeApple([
      {
        status: 200,
        body: { access_token: 'access-1', id_token: idToken('apple-sub') },
      },
      { status: 200 },
    ]);

    await expect(run(fetchFn)).resolves.toBe('revoked');
    expect(calls[1].fields).toMatchObject({
      token: 'access-1',
      token_type_hint: 'access_token',
    });
  });

  it("doesn't revoke a code from a different Apple account", async () => {
    const { fetchFn, calls } = fakeApple([
      {
        status: 200,
        body: { refresh_token: 'refresh-1', id_token: idToken('someone-else') },
      },
    ]);

    await expect(run(fetchFn)).resolves.toBe('wrong-apple-account');
    expect(calls).toHaveLength(1);
  });

  it('reports each failure without throwing', async () => {
    await expect(
      revokeAppleSignIn({
        authorizationCode: 'c',
        appleUserIds: ['a'],
        config: null,
      }),
    ).resolves.toBe('not-configured');
    await expect(run(fakeApple([]).fetchFn, [])).resolves.toBe(
      'no-apple-account',
    );
    await expect(
      run(
        fakeApple([{ status: 400, body: { error: 'invalid_grant' } }]).fetchFn,
      ),
    ).resolves.toBe('exchange-failed');
    await expect(run(fakeApple([new Error('offline')]).fetchFn)).resolves.toBe(
      'exchange-failed',
    );
    await expect(
      run(
        fakeApple([
          {
            status: 200,
            body: { refresh_token: 'r', id_token: idToken('apple-sub') },
          },
          { status: 500 },
        ]).fetchFn,
      ),
    ).resolves.toBe('revoke-failed');
  });
});

describe('isAppleProvider', () => {
  it('matches both names Clerk uses', () => {
    expect(isAppleProvider('apple')).toBe(true);
    expect(isAppleProvider('oauth_apple')).toBe(true);
    expect(isAppleProvider('oauth_google')).toBe(false);
  });
});

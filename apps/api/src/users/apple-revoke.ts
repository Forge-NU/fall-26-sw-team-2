import { createPrivateKey, sign } from 'node:crypto';

// Revokes Sign in with Apple when an account is deleted (#256 ACCT-6, Apple
// guideline 5.1.1(v), TN3194). Clerk's native Apple flow only receives Apple's
// identity token, so Clerk has no Apple token to revoke. Instead the app asks
// Apple for a fresh one-time authorization code when the person confirms the
// delete, and the API trades it for a refresh token here and revokes that.
//
// Off until the team's Sign in with Apple key is set (APPLE_TEAM_ID,
// APPLE_SIGN_IN_KEY_ID, APPLE_SIGN_IN_PRIVATE_KEY; see docs/process/deployment.md).
// It never throws: deleting the account must not depend on Apple.

const APPLE = 'https://appleid.apple.com';
/** The app's bundle ID: native Sign in with Apple codes are issued to it */
const DEFAULT_CLIENT_ID = 'com.forgenu.yuji';

export type AppleRevokeConfig = {
  teamId: string;
  keyId: string;
  /** The .p8 key's PEM text. A value with literal "\n" is accepted too. */
  privateKey: string;
  clientId: string;
};

export type AppleRevokeResult =
  | 'revoked'
  | 'not-configured'
  | 'no-apple-account'
  | 'exchange-failed'
  | 'wrong-apple-account'
  | 'revoke-failed';

type Fetch = typeof fetch;

export function appleRevokeConfig(
  env: NodeJS.ProcessEnv = process.env,
): AppleRevokeConfig | null {
  const teamId = env['APPLE_TEAM_ID']?.trim();
  const keyId = env['APPLE_SIGN_IN_KEY_ID']?.trim();
  const privateKey = env['APPLE_SIGN_IN_PRIVATE_KEY']?.replace(/\\n/g, '\n');
  if (!teamId || !keyId || !privateKey?.trim()) return null;
  return {
    teamId,
    keyId,
    privateKey,
    clientId: env['APPLE_CLIENT_ID']?.trim() || DEFAULT_CLIENT_ID,
  };
}

const base64url = (data: Buffer | string) =>
  Buffer.from(data).toString('base64url');

/** The client secret Apple's token endpoints want: an ES256 JWT signed with the team's key. */
export function appleClientSecret(
  config: AppleRevokeConfig,
  now = new Date(),
): string {
  const issuedAt = Math.floor(now.getTime() / 1000);
  const header = base64url(
    JSON.stringify({ alg: 'ES256', kid: config.keyId, typ: 'JWT' }),
  );
  const payload = base64url(
    JSON.stringify({
      iss: config.teamId,
      iat: issuedAt,
      exp: issuedAt + 5 * 60,
      aud: APPLE,
      sub: config.clientId,
    }),
  );
  const signature = sign('sha256', Buffer.from(`${header}.${payload}`), {
    key: createPrivateKey(config.privateKey),
    dsaEncoding: 'ieee-p1363',
  });
  return `${header}.${payload}.${base64url(signature)}`;
}

/** The `sub` claim of an id token Apple just sent us over TLS. */
function idTokenSubject(idToken: unknown): string | null {
  if (typeof idToken !== 'string') return null;
  const payload = idToken.split('.')[1];
  if (!payload) return null;
  try {
    const claims = JSON.parse(
      Buffer.from(payload, 'base64url').toString('utf8'),
    ) as { sub?: unknown };
    return typeof claims.sub === 'string' ? claims.sub : null;
  } catch {
    return null;
  }
}

function form(fields: Record<string, string>): RequestInit {
  return {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(fields).toString(),
  };
}

/**
 * Trades the app's authorization code for Apple tokens and revokes them.
 * Only revokes when the code belongs to one of `appleUserIds`, the Apple
 * accounts linked to the user being deleted.
 */
export async function revokeAppleSignIn({
  authorizationCode,
  appleUserIds,
  config,
  fetchFn = fetch,
  now = new Date(),
}: {
  authorizationCode: string;
  appleUserIds: string[];
  config: AppleRevokeConfig | null;
  fetchFn?: Fetch;
  now?: Date;
}): Promise<AppleRevokeResult> {
  if (!config) return 'not-configured';
  if (appleUserIds.length === 0) return 'no-apple-account';

  let clientSecret: string;
  let tokens: {
    refresh_token?: unknown;
    access_token?: unknown;
    id_token?: unknown;
  };
  try {
    clientSecret = appleClientSecret(config, now);
    const response = await fetchFn(
      `${APPLE}/auth/token`,
      form({
        client_id: config.clientId,
        client_secret: clientSecret,
        code: authorizationCode,
        grant_type: 'authorization_code',
      }),
    );
    if (!response.ok) return 'exchange-failed';
    tokens = (await response.json()) as typeof tokens;
  } catch {
    return 'exchange-failed';
  }

  const subject = idTokenSubject(tokens.id_token);
  if (!subject || !appleUserIds.includes(subject)) return 'wrong-apple-account';

  const [token, hint] =
    typeof tokens.refresh_token === 'string'
      ? [tokens.refresh_token, 'refresh_token']
      : typeof tokens.access_token === 'string'
        ? [tokens.access_token, 'access_token']
        : [null, null];
  if (!token || !hint) return 'exchange-failed';

  try {
    const response = await fetchFn(
      `${APPLE}/auth/revoke`,
      form({
        client_id: config.clientId,
        client_secret: clientSecret,
        token,
        token_type_hint: hint,
      }),
    );
    return response.ok ? 'revoked' : 'revoke-failed';
  } catch {
    return 'revoke-failed';
  }
}

/** Clerk names Apple `apple` on some objects and `oauth_apple` on others */
export function isAppleProvider(provider: string): boolean {
  return provider === 'apple' || provider === 'oauth_apple';
}

// Lets one Clerk user skip Device Trust (#234 REL-4): the email code Clerk asks
// for when a password sign-in comes from a device it hasn't seen. The App
// Review demo account needs this, because the reviewer can't open its inbox.
// See docs/release-process.md#app-review-demo-account.
//
// @clerk/backend's updateUser has no field for this yet, so it calls the
// Backend API directly. Clerk's API reference doesn't list the field either,
// so after setting it this reads the user back and fails if it didn't stick.

const CLERK_API = 'https://api.clerk.com/v1';

type ClerkUser = { id: string; bypass_client_trust?: boolean };
type Fetch = typeof fetch;

export const DEVICE_TRUST_USAGE =
  'Usage: device-trust <user id | email> <on | off | show>\n' +
  '  on    the user skips the new-device email code\n' +
  '  off   the user gets it again, like everyone else\n' +
  '  show  prints the current setting';

export type DeviceTrustCommand = { who: string; action: 'on' | 'off' | 'show' };

export function parseDeviceTrustArgs(
  argv: string[],
): DeviceTrustCommand | null {
  const [who, action] = argv;
  if (!who || (action !== 'on' && action !== 'off' && action !== 'show'))
    return null;
  return { who, action };
}

async function clerk<T>(
  fetchFn: Fetch,
  secretKey: string,
  path: string,
  init?: RequestInit,
): Promise<T> {
  const response = await fetchFn(`${CLERK_API}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${secretKey}`,
      'Content-Type': 'application/json',
    },
  });
  if (!response.ok) {
    throw new Error(
      `Clerk ${init?.method ?? 'GET'} ${path} failed with ${response.status}: ${await response.text()}`,
    );
  }
  return (await response.json()) as T;
}

async function findUser(
  fetchFn: Fetch,
  secretKey: string,
  who: string,
): Promise<ClerkUser> {
  if (who.startsWith('user_'))
    return clerk<ClerkUser>(
      fetchFn,
      secretKey,
      `/users/${encodeURIComponent(who)}`,
    );
  const matches = await clerk<ClerkUser[]>(
    fetchFn,
    secretKey,
    `/users?email_address=${encodeURIComponent(who)}&limit=2`,
  );
  if (matches.length !== 1)
    throw new Error(
      `Expected one Clerk user with email ${who}, found ${matches.length}`,
    );
  return matches[0];
}

/** Returns the user's id and their setting after the command. */
export async function runDeviceTrust(
  { who, action }: DeviceTrustCommand,
  secretKey: string,
  fetchFn: Fetch = fetch,
): Promise<{ id: string; bypass: boolean }> {
  const user = await findUser(fetchFn, secretKey, who);
  if (action === 'show')
    return { id: user.id, bypass: user.bypass_client_trust === true };

  const want = action === 'on';
  await clerk(fetchFn, secretKey, `/users/${encodeURIComponent(user.id)}`, {
    method: 'PATCH',
    body: JSON.stringify({ bypass_client_trust: want }),
  });
  const after = await clerk<ClerkUser>(
    fetchFn,
    secretKey,
    `/users/${encodeURIComponent(user.id)}`,
  );
  if (after.bypass_client_trust !== want) {
    throw new Error(
      'Clerk accepted the change but the user still reads ' +
        `bypass_client_trust=${String(after.bypass_client_trust)}. This instance may not support ` +
        'the per-user flag: turn Device Trust off for the instance instead (see docs/release-process.md).',
    );
  }
  return { id: user.id, bypass: want };
}

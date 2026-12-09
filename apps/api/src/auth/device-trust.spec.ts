import { parseDeviceTrustArgs, runDeviceTrust } from './device-trust';

type Call = { url: string; method: string; body?: unknown };

/** A fake Clerk API holding one user, recording every call. */
function fakeClerk(
  user: { id: string; email: string; bypass_client_trust?: boolean },
  { ignorePatch = false } = {},
) {
  const calls: Call[] = [];
  const json = (data: unknown, status = 200) =>
    new Response(JSON.stringify(data), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });

  const fetchFn = jest.fn((input: string, init?: RequestInit) => {
    const url = input;
    const method = init?.method ?? 'GET';
    const body =
      typeof init?.body === 'string'
        ? (JSON.parse(init.body) as { bypass_client_trust?: boolean })
        : undefined;
    calls.push({ url, method, body });
    const record = {
      id: user.id,
      bypass_client_trust: user.bypass_client_trust,
    };

    if (url.includes('/users?email_address=')) {
      const email = decodeURIComponent(
        url.split('email_address=')[1].split('&')[0],
      );
      return Promise.resolve(json(email === user.email ? [record] : []));
    }
    if (url.endsWith(`/users/${user.id}`)) {
      if (method === 'PATCH' && !ignorePatch)
        user.bypass_client_trust = body?.bypass_client_trust;
      return Promise.resolve(json(record));
    }
    return Promise.resolve(
      json({ errors: [{ code: 'resource_not_found' }] }, 404),
    );
  });
  return { fetchFn: fetchFn as unknown as typeof fetch, calls };
}

describe('parseDeviceTrustArgs', () => {
  it('reads who and the action', () => {
    expect(parseDeviceTrustArgs(['user_1', 'on'])).toEqual({
      who: 'user_1',
      action: 'on',
    });
    expect(parseDeviceTrustArgs(['demo@example.com', 'show'])).toEqual({
      who: 'demo@example.com',
      action: 'show',
    });
  });

  it('rejects a missing or unknown action', () => {
    expect(parseDeviceTrustArgs([])).toBeNull();
    expect(parseDeviceTrustArgs(['user_1'])).toBeNull();
    expect(parseDeviceTrustArgs(['user_1', 'yes'])).toBeNull();
  });
});

describe('runDeviceTrust', () => {
  it('turns the bypass on by user id, sending only that field, and reads it back', async () => {
    const { fetchFn, calls } = fakeClerk({
      id: 'user_1',
      email: 'demo@example.com',
    });

    await expect(
      runDeviceTrust({ who: 'user_1', action: 'on' }, 'sk_test', fetchFn),
    ).resolves.toEqual({
      id: 'user_1',
      bypass: true,
    });
    const patch = calls.find((call) => call.method === 'PATCH');
    expect(patch).toEqual({
      url: 'https://api.clerk.com/v1/users/user_1',
      method: 'PATCH',
      body: { bypass_client_trust: true },
    });
    expect(calls.at(-1)?.method).toBe('GET');
  });

  it('finds the user by email', async () => {
    const { fetchFn } = fakeClerk({
      id: 'user_1',
      email: 'demo@example.com',
      bypass_client_trust: true,
    });
    await expect(
      runDeviceTrust(
        { who: 'demo@example.com', action: 'off' },
        'sk_test',
        fetchFn,
      ),
    ).resolves.toEqual({
      id: 'user_1',
      bypass: false,
    });
  });

  it('shows the setting without changing it', async () => {
    const { fetchFn, calls } = fakeClerk({
      id: 'user_1',
      email: 'demo@example.com',
    });
    await expect(
      runDeviceTrust({ who: 'user_1', action: 'show' }, 'sk_test', fetchFn),
    ).resolves.toEqual({
      id: 'user_1',
      bypass: false,
    });
    expect(calls.some((call) => call.method === 'PATCH')).toBe(false);
  });

  it('fails when no user has that email', async () => {
    const { fetchFn } = fakeClerk({ id: 'user_1', email: 'demo@example.com' });
    await expect(
      runDeviceTrust(
        { who: 'other@example.com', action: 'on' },
        'sk_test',
        fetchFn,
      ),
    ).rejects.toThrow('found 0');
  });

  it('fails when Clerk ignores the field, pointing at the instance setting', async () => {
    const { fetchFn } = fakeClerk(
      { id: 'user_1', email: 'demo@example.com' },
      { ignorePatch: true },
    );
    await expect(
      runDeviceTrust({ who: 'user_1', action: 'on' }, 'sk_test', fetchFn),
    ).rejects.toThrow('turn Device Trust off for the instance');
  });
});

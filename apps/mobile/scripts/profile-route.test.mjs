import assert from 'node:assert/strict';
import test from 'node:test';

import { profileRoute } from '../src/lib/profile-route.ts';

test("your own name opens My Profile", () => {
  assert.deepEqual(profileRoute('u1', 'u1'), { kind: 'mine', href: '/profile' });
});

test("someone else's opens their profile", () => {
  assert.deepEqual(profileRoute('u2', 'u1'), {
    kind: 'theirs',
    href: { pathname: '/users/[id]', params: { id: 'u2' } },
  });
});

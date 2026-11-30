// Where a tap on a name or face goes (PROF-4 #178), kept free of React Native
// so the node tests can import it.

/** Your own profile is the My Profile tab; anyone else's opens on top */
export type ProfileRoute =
  | { kind: 'mine'; href: '/profile' }
  | { kind: 'theirs'; href: { pathname: '/users/[id]'; params: { id: string } } };

export function profileRoute(userId: string, meId: string): ProfileRoute {
  return userId === meId
    ? { kind: 'mine', href: '/profile' }
    : { kind: 'theirs', href: { pathname: '/users/[id]', params: { id: userId } } };
}

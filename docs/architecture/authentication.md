# Authentication and onboarding

## Ownership

Clerk owns sign-up, sign-in, verification codes, credentials and sessions. The mobile app uses Clerk's Expo SDK with its SecureStore token cache. The API validates Clerk bearer tokens with `ClerkAuthGuard`; clients never send a user ID for `/api/me` operations.

## Sign-up and sign-in

- **Sign-up:** email plus a password (8+ characters), then an emailed code.
- **Sign-in:** email or username plus password. No code, except when Clerk's Device Trust (status `needs_client_trust`) asks for one on a new device; the app then sends an email code. The App Review demo account must skip it: see [release-process.md](../release-process.md#app-review-demo-account).
- **Apple or Google:** `components/auth/social-sign-in.tsx`. Clerk creates the account on first use, then onboarding asks for a username. These accounts have no password to reset.
- **Forgot password:** a reset code to the email, then a new password.

Phone numbers aren't supported: SMS needs a paid Clerk plan.

Sign-in by username works because Yuji copies each username to the Clerk user when onboarding or `PATCH /api/me` sets it. The Clerk call runs inside the database transaction, so if Clerk rejects the name the Yuji row is unchanged. Yuji's database stays the source of truth for availability and lookups.

### Clerk Dashboard settings (User & authentication)

| Setting | Value |
| --- | --- |
| Email | Sign-up on, verify at sign-up with **email code**, sign-in on |
| Phone | Off |
| Password | **On**, required |
| Username | **On** for sign-in, **not required at sign-up** (the app sets it after onboarding) |
| First and last name | Off or optional; onboarding collects them |

If Clerk requires a field the app doesn't collect, the app says which.

## Profile rows

The `User` row is created by Clerk's `user.created` webhook. The webhook and onboarding (`POST /api/me/profile`) both upsert on Clerk's user ID, so retries, or onboarding finishing first, can't create a second row. The onboarding upsert is also the local-dev fallback when no tunnel is running.

**Decision: `username` is nullable until onboarding** rather than a placeholder. The app treats a null username as "needs onboarding", Postgres allows many nulls under a unique index, and there are no placeholder names to avoid or clean up. `email` is also nullable, so phone sign-ups could be added without a migration.

Usernames are 4-30 letters, numbers or underscores (Clerk's rules, since Clerk stores them too), trimmed and lowercased. A unique index on `lower(username)` is authoritative over the onboarding screen's availability check.

## Mobile routing and API requests

`apps/mobile/src/components/auth-gate.tsx` waits for Clerk to restore its session. Signed-out users see the auth screen. Then it loads `GET /api/me`; a 404 (webhook still in flight) or a null username shows onboarding. The tabs aren't rendered until a username is set.

Nothing of one account carries over to the next, however the session ended: the gate clears the query cache and the copy saved on the phone, post drafts are hidden and queued story uploads cancelled.

Requests send `Authorization: Bearer <token>` from Clerk's `getToken()`. No session token is copied into app-managed storage.

## API contracts

All need a valid Clerk token; a missing or invalid one is a 401. Types are in `apps/shared-types/src/`.

| Endpoint | Behavior and errors |
| --- | --- |
| `GET /api/me` | Your profile. `username: null` before onboarding; 404 while the webhook is in flight. |
| `POST /api/me/profile` | Creates or completes your profile. 409 username taken. |
| `GET /api/users/username-availability` | Case-insensitive. |
| `GET /api/users/:username`, `GET /api/users/id/:id` | A profile. 404 if either of you blocked the other. |
| `DELETE /api/me` | Account deletion, below. |

### `DELETE /api/me`

One transaction deletes your rows (cascading to your content), records your S3 prefix (`users/{userId}/`) in `pending_media_deletions`, and deletes the Clerk user. If anything fails it all rolls back with no photo touched, so the request can be retried. After commit the API deletes the S3 prefix with retries; if S3 still fails the request succeeds and the [cleanup job](stories.md#cleanup-job) finishes.

For Sign in with Apple users, the app sends a fresh Apple authorization code so the API can revoke the Apple sign-in first (Apple requires this). Revocation never blocks the deletion, and does nothing until the Apple key is configured ([deployment.md](../process/deployment.md)).

## Clerk webhook

`POST /api/webhooks/clerk` verifies the signature against `CLERK_WEBHOOK_SIGNING_SECRET` using the raw body.

- `user.created` creates the row. `user.updated` syncs only the email.
- `user.deleted` deletes rows and S3 objects the same way as `DELETE /api/me`.
- Other events are acknowledged and ignored.

For local development, run the API and a [Cloudflare Quick Tunnel](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/):

```sh
cd apps/api && npm run start:dev
cloudflared tunnel --url http://localhost:3000
```

In the Clerk Dashboard, add an endpoint at `<tunnel-url>/api/webhooks/clerk` for those three events and put its signing secret in `apps/api/.env`. The tunnel URL changes on restart, so update the endpoint each time. Other setup is in the [README](../../README.md#getting-started).

## Tests

`apps/api/test/auth.e2e-spec.ts` expects 401 from every protected route; add new routes to its list. `test/users.e2e-spec.ts` covers webhooks, onboarding, usernames and account deletion.

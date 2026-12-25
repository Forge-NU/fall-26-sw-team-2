# Media Uploads

Photos go straight from the app to S3 through a presigned PUT URL; the API never handles the file. The app asks the API for an upload URL, uploads to it, then sends the returned `s3Key` to the post, story or profile endpoint. Posts, stories and avatars all use this one flow.

```mermaid
sequenceDiagram
    participant App
    participant API
    participant S3
    App->>API: POST /api/media/uploads { purpose, contentType, fileSize }
    API-->>App: { s3Key, uploadUrl, expiresAt }
    App->>S3: PUT uploadUrl (Content-Type, Content-Length must match)
    S3-->>App: 200
    App->>API: POST /api/posts { media: [{ s3Key, ... }] }
```

## Limits

Product limits are in [`mvp-decisions.md`](../product/mvp-decisions.md); stories and avatars use the post photo rules. JPEG only, up to 10 MB, upload URL valid 15 minutes, read URLs 1 hour. The app first resizes to a longest edge of 2,048 px at about 80% quality.

The server enforces type and size, not just the app: the API rejects other values (`400`), and both are signed into the URL, so S3 rejects (`403`) an upload whose headers don't match.

## Key scheme

`users/{userId}/{posts|stories|avatars}/{uuid}.jpg`

- The server picks the key; the app can't.
- Post and story endpoints check that each key is under the caller's own prefix, so nobody can attach someone else's upload.
- Avatars: `PATCH /api/me` takes `avatarKey` (or `null` to remove it) and accepts only the caller's avatar uploads. `users.avatar_url` holds either that key or the Clerk image URL a new profile starts with. Clerk's image is copied only when the row is created, so webhooks never overwrite an uploaded or removed photo. Replacing an uploaded avatar deletes the old object. Responses always send a URL (`apps/api/src/common/avatar.ts`).
- Everything a user uploads is under `users/{userId}/`, so account deletion is one prefix delete (see [`data-model.md`](data-model.md#s3-objects)).

## Endpoint

`POST /api/media/uploads`: signed-in users, rate limited. Types: `CreateUploadRequest` and `CreateUploadResponse` in `apps/shared-types/src/`. A URL is for one file; if it expires, ask for a new one. Without `S3_BUCKET_NAME` (local), `uploadUrl` points at `https://media.invalid/`, which never accepts an upload.

## Mobile

Every photo goes pick, prepare, upload (`apps/mobile/src/lib/media/`; `hooks/use-photo-upload.ts` for screens without their own queue).

- **`preparePhoto` is required.** Library photos are often HEIC or PNG. Don't fall back to the original if it fails.
- Uploads retry network and server errors; pass `retryDelaysMs: []` when the caller has its own retry loop, like the story queue.
- The S3 PUT uses `XMLHttpRequest`, not the API client: `fetch` can't report upload progress, and an `Authorization` header would make S3 reject the request.
- Avatars pass `{ square: true }` to both the picker and `preparePhoto`, because the picker can't always enforce the crop.
- Mocks: `EXPO_PUBLIC_API_MOCKS=all` fakes uploads (never set it in a build); `EXPO_PUBLIC_MOCK_UPLOAD_FAILURE_RATE=1` makes them fail.

## Bucket setup

The bucket is private; on staging it's created by `infra/lib/data-stack.ts` and the API's role is set in `infra/lib/api-stack.ts` ([deployment.md](../process/deployment.md)). The API reads `S3_BUCKET_NAME` and `AWS_REGION`.

Its credentials (ECS task role on staging, your AWS profile locally) need `s3:PutObject`, `s3:GetObject` and `s3:DeleteObject` on `users/*`, plus `s3:ListBucket` limited to the `users/` prefix so account deletion can find everything. A presigned URL can only do what the credentials that signed it can do.

## Orphaned uploads

An upload that never ends up in a post, story or profile stays in S3, and nothing cleans these up. Account deletion still removes them.

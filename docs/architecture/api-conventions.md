# API Conventions

Shared patterns for every API endpoint and the `shared-types` contract.

- All routes are under `/api` (`app.setGlobalPrefix` in `apps/api/src/main.ts`). Controllers use the resource path only.
- Get the signed-in Clerk user ID with `@CurrentUser()` behind `ClerkAuthGuard`, not by casting the request.
- Request bodies and queries are class-validator DTOs. The global `ValidationPipe` rejects unknown fields with a 400.
- Response types live in `shared-types` and controllers return them.

## Error Response Shape

Every error has `statusCode`, `message`, `error`, `path` and `timestamp` (`apps/api/src/common/filters/http-exception.filter.ts`). Messages from 500s are replaced with a generic one.

The same filter maps Prisma errors: `P2002` (unique constraint) to 409 and `P2025` (record not found) to 404. Let them propagate unless a service needs a different result, such as an idempotent write.

## Cursor-Based Pagination

Paginated list endpoints use `apps/api/src/common/pagination.ts`. Don't write another one. (Search still has its own cursor in `apps/api/src/search/search-cursor.ts`.)

- Query: `?cursor=<nextCursor from the last page>&limit=<1-50, default 20>`, validated by `PaginationQueryDto`.
- Response: `PaginatedResponse<T>`, `{ items, nextCursor }`. `nextCursor` is `null` on the last page.
- A cursor is opaque to clients. A malformed one, or one from a different list, is 400 `Invalid cursor`, and the app should reload from the first page.

A cursor holds the list it belongs to, including its filters (`trips:${userId}`), so it can't be replayed on another list, and the sort key of the last row, ending with its id. The next page is the rows after that key (a keyset). Holding values instead of a row reference means it still works if that row is deleted, and it can page non-unique orders such as a date or a score. So the order must end with a unique column and no sort column may be nullable.

For a Prisma list, define the order once with `keyset()` and use it for `orderBy`, the filter and the cursor; `apps/api/src/follows/follows.service.ts` is a small example. Fetch `limit + 1` rows and pass them to `buildPage`. `after()` returns an `OR`, so if the list's filter has its own `OR`, combine them with `AND` instead of spreading.

For SQL that Prisma can't express, such as the stories feed, use `decodeCursor` and `encodeCursor` with the same keyset comparison.

## Shared Types Package

`apps/shared-types/src/` is the only copy of the contract between the API and the app: don't redeclare response types in `apps/api` or `apps/mobile`. Add types to the file for their area and re-export them from `index.ts`, then run `npm run build -w shared-types`.

- Relative imports inside the package need the `.js` extension. It builds with `nodenext`, like the API, so the build fails without it. Otherwise the API couldn't resolve the module and would silently type it as `any`.
- The API uses `import type`, so it never loads the package at runtime.
- The app's `tsconfig.json` points `shared-types` at the source directory, so a type change shows up there without a build.

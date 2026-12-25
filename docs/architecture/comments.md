# Comments

Product rules: [`mvp-decisions.md`](../product/mvp-decisions.md#comments). Schema and constraints: `apps/api/prisma/models/comment.prisma` and its migration. Types: `CommentResponse` and `CreateCommentRequest` in `apps/shared-types/src/content.ts`.

## Overview

- Comments are on posts, 1 to 500 characters after trimming, counted by code point as Postgres counts (so ❤️ is 2).
- Replies go one level deep, like Instagram.
- You can delete only your own comments. Not even the post's owner can delete someone else's.
- No editing, no comment notifications, and no moderation by the post's owner in the MVP.

### Replies

A reply with a `parentCommentId`:

1. The parent has to exist (404 `Comment not found`, also when its author is blocked either way) and be on the same post (400).
2. If the parent is top-level, the new comment goes under it, with no mention.
3. If the parent is a reply, the new comment goes under **the parent's top-level comment**, and `replyTo` is the parent's author (none if that's you).

So `parent_comment_id` always points at a top-level comment. The database can't check this, so the API does. The body isn't changed: the app shows `replyTo` as the @mention in front of the text.

### Deletion

| What's deleted | What happens to comments |
|---|---|
| A post (or its trip) | Its comments and replies are deleted |
| A top-level comment | Its replies are deleted |
| A reply | Only that reply |
| An account | Their comments are deleted (with all replies under their top-level comments). Mentions of them become `replyTo: null` |

`reply_to_user_id` is set null rather than cascading because a mention isn't ownership: if Bob deletes his account, Alice's reply to him stays.

## Visibility

Comments follow the post's trip ([`trip-rules.ts`](../../apps/api/src/trips/trip-rules.ts)).

- On a published trip, anyone who can see the post can read and add comments.
- On a draft, only the owner can comment. Collaborators can read them; writing or deleting is 403.
- A post you can't see is `404 Post not found`, so drafts don't leak, and a comment on one is `404 Comment not found`.
- A block in either direction hides the post and its comments from someone blocked by or blocking its owner, and hides two blocked people's comments from each other (`apps/api/src/common/blocks.ts`).

## Endpoints

All need a Clerk session. Errors use the [shared shape](api-conventions.md#error-response-shape), and lists use [cursor pagination](api-conventions.md#cursor-based-pagination), oldest first.

| Endpoint | Notes |
|---|---|
| `POST /api/posts/:id/comments` | 201. For a reply to a reply, the returned `parentCommentId` is the top-level comment, not the one sent. A post deleted mid-write is still `404 Post not found`. |
| `GET /api/posts/:id/comments` | Top-level comments only, each with `replyCount`. |
| `GET /api/comments/:id/replies` | 400 if the comment is itself a reply. |
| `DELETE /api/comments/:id` | 204. 403 if it isn't yours, even on your own post. |

A post's `commentCount` includes replies.

## Mobile

- The comment list and composer are `apps/mobile/src/components/comments/`. They open in a `formSheet` route over post detail (`app/posts/[id]/comments.tsx`), at half height so the post still shows, dragging up to full. The comment button on a `PostCard` opens post detail, not the sheet.
- Tapping Reply on someone else's reply prefills `@username `. The app strips it from the body before sending, because the API stores it as `replyTo`.
- Delete asks first and warns when replies will go too. The comment disappears straight away and comes back if the request fails; a 404 counts as already deleted.
- A new comment is appended only once the API returns it, and only if the last page is loaded, so it can't show twice.
- A 404 `Post not found` shows "Post no longer available".

import type { InfiniteData } from '@tanstack/react-query';
import type { CommentResponse, PaginatedResponse } from 'shared-types';

export const COMMENT_MAX_LENGTH = 500;

export const commentKeys = {
  /** A post's top-level comments */
  list: (postId: string) => ['posts', postId, 'comments'] as const,
  replies: (commentId: string) => ['comments', commentId, 'replies'] as const,
};

export type CommentPages = InfiniteData<PaginatedResponse<CommentResponse>>;

/** Characters the way Postgres's char_length counts them: by code point, so ❤️ is 2. */
export function commentLength(text: string): number {
  return Array.from(text.trim()).length;
}

/** The composer's Post button is off when there's nothing to send or it's over the limit. */
export function canSendComment(body: string): boolean {
  const length = commentLength(body);
  return length > 0 && length <= COMMENT_MAX_LENGTH;
}

/** The delete confirm's message: only a top-level comment with replies takes them with it (POST-04b) */
export function commentDeleteMessage(comment: CommentResponse): string | undefined {
  return comment.parentCommentId || !comment.replyCount ? undefined : 'Its replies will be deleted too.';
}

/** What the composer starts with when replying: an @mention only for a reply to someone else's reply. */
export function replyPrefill(target: CommentResponse, myId: string | undefined): string {
  return target.parentCommentId && target.author.id !== myId ? `@${target.author.username} ` : '';
}

/**
 * The body to send. The API stores the mention as `replyTo` and the app shows
 * it in front of the text, so the prefilled @mention comes off the body.
 */
export function bodyToSend(text: string, target: CommentResponse | null, myId: string | undefined): string {
  const prefill = target ? replyPrefill(target, myId).trim() : '';
  const trimmed = text.trim();
  if (prefill && (trimmed === prefill || trimmed.startsWith(`${prefill} `))) {
    return trimmed.slice(prefill.length).trim();
  }
  return trimmed;
}

const hasComment = (data: CommentPages, commentId: string) =>
  data.pages.some((page) => page.items.some((item) => item.id === commentId));

/**
 * Adds a new comment at the end of the list, since lists are oldest first.
 * Only once the last page is loaded (#188): while more pages are left, the
 * comment belongs after them, and loading the next one brings it in, so adding
 * it now would show it mid-list and then again. Returns `data` itself when it
 * doesn't add it: nothing loaded, more pages left, or already there.
 */
export function appendComment(data: CommentPages | undefined, comment: CommentResponse): CommentPages | undefined {
  const last = data ? data.pages.length - 1 : -1;
  if (!data || last < 0 || data.pages[last].nextCursor || hasComment(data, comment.id)) return data;
  const pages = [...data.pages];
  pages[last] = { ...pages[last], items: [...pages[last].items, comment] };
  return { ...data, pages };
}

// The API's order: createdAt, then id
const comesBefore = (a: CommentResponse, b: CommentResponse) =>
  a.createdAt < b.createdAt || (a.createdAt === b.createdAt && a.id < b.id);

/**
 * Puts one comment back where it goes among the loaded ones, after a delete
 * fails. Only that comment, so another delete that went through in the
 * meantime stays deleted (#188). Returns `data` itself if nothing is loaded or
 * it's already there.
 */
export function restoreComment(data: CommentPages | undefined, comment: CommentResponse): CommentPages | undefined {
  if (!data || data.pages.length === 0 || hasComment(data, comment.id)) return data;
  // Before the first loaded comment that comes after it, else at the end
  let pageIndex = data.pages.length - 1;
  let itemIndex = data.pages[pageIndex].items.length;
  for (const [p, page] of data.pages.entries()) {
    const i = page.items.findIndex((item) => comesBefore(comment, item));
    if (i >= 0) {
      pageIndex = p;
      itemIndex = i;
      break;
    }
  }
  const pages = [...data.pages];
  const items = [...pages[pageIndex].items];
  items.splice(itemIndex, 0, comment);
  pages[pageIndex] = { ...pages[pageIndex], items };
  return { ...data, pages };
}

/** Takes a comment out of every loaded page. */
export function removeComment(data: CommentPages | undefined, commentId: string): CommentPages | undefined {
  if (!data?.pages.some((page) => page.items.some((item) => item.id === commentId))) return data;
  return {
    ...data,
    pages: data.pages.map((page) => ({ ...page, items: page.items.filter((item) => item.id !== commentId) })),
  };
}

/** Moves a top-level comment's replyCount by `delta`, never below zero. */
export function adjustReplyCount(
  data: CommentPages | undefined,
  commentId: string,
  delta: number,
): CommentPages | undefined {
  if (!data?.pages.some((page) => page.items.some((item) => item.id === commentId))) return data;
  return {
    ...data,
    pages: data.pages.map((page) => ({
      ...page,
      items: page.items.map((item) =>
        item.id === commentId ? { ...item, replyCount: Math.max(0, item.replyCount + delta) } : item,
      ),
    })),
  };
}

/** "now", "5m", "3h", "2d", "4w", then the date. Instagram-style. */
export function formatTimeAgo(iso: string, now = Date.now()): string {
  const seconds = Math.max(0, (now - Date.parse(iso)) / 1000);
  if (seconds < 60) return 'now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`;
  if (seconds < 86_400) return `${Math.floor(seconds / 3600)}h`;
  if (seconds < 7 * 86_400) return `${Math.floor(seconds / 86_400)}d`;
  if (seconds < 52 * 7 * 86_400) return `${Math.floor(seconds / (7 * 86_400))}w`;
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

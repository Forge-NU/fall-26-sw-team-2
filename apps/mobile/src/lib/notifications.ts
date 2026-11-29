import type { InfiniteData } from '@tanstack/react-query';
import type { NotificationResponse, PaginatedResponse, TripInviteStatus } from 'shared-types';

import { displayName } from '@/lib/display-name';

export type NotificationPages = InfiniteData<PaginatedResponse<NotificationResponse>>;

/** Past this the badge shows "9+" */
export const BADGE_MAX = 9;

/** The bell's badge: nothing at 0, then the count up to 9, then "9+". */
export function badgeText(count: number | undefined): string | null {
  if (!count || count < 1) return null;
  return count > BADGE_MAX ? `${BADGE_MAX}+` : String(count);
}

export function bellLabel(count: number | undefined): string {
  return count && count > 0 ? `Notifications, ${count} unread` : 'Notifications';
}

/** What an answered invite says in place of Accept and Decline */
export const INVITE_STATE_TEXT: Record<Exclude<TripInviteStatus, 'pending'>, string> = {
  accepted: 'You joined this trip',
  declined: 'You declined',
  cancelled: 'This invite was cancelled',
};

/**
 * Whether the inbox knows how to show this row. Types added later (likes,
 * follows) stay hidden in this version of the app instead of reading wrong.
 */
export function isShownNotification(n: NotificationResponse): boolean {
  if (!n.trip) return false;
  return n.type === 'trip_invite_accepted' || (n.type === 'trip_invite' && n.invite !== null);
}

/** The row's sentence, split so the screen can bold the name and the trip. */
export function notificationParts(n: NotificationResponse): { name: string; verb: string; trip: string } {
  const name = displayName(n.actor);
  const trip = n.trip?.title ?? 'a trip';
  return n.type === 'trip_invite_accepted'
    ? { name, verb: ' joined ', trip }
    : { name, verb: ' invited you to ', trip };
}

/**
 * Whether members can open a shared trip. Most shared trips are drafts while
 * people plan them, and only #133 COLLAB-2 let members see drafts, so before
 * that an accepted invite would have opened "Trip not found".
 */
export const MEMBERS_SEE_DRAFTS = true;

/**
 * The trip a tap opens, or null when the row isn't tappable. You can only open
 * a trip you're on: someone joining yours, or an invite you accepted. A pending,
 * declined or cancelled invite's trip may be a draft you can't see, and so is an
 * accepted one until members can see drafts. "Joined" rows go to the owner,
 * who can always see their own trip. Nothing opens once the API says you
 * can't open the trip anymore (you left or were removed from a draft).
 */
export function notificationTripId(n: NotificationResponse, membersSeeDrafts = MEMBERS_SEE_DRAFTS): string | null {
  if (!n.trip) return null;
  // `=== false`, so an API from before canOpen still opens accepted invites
  if (n.trip.canOpen === false) return null;
  if (n.type === 'trip_invite_accepted') return n.trip.id;
  return membersSeeDrafts && n.invite?.status === 'accepted' ? n.trip.id : null;
}

/**
 * Whether the inbox list has finished a fetch since the screen opened. A
 * cached list from an earlier visit doesn't count: it refetches on open, and
 * marking read before that lands would hide which rows are new.
 */
export function loadedSinceOpen(openedAt: number, list: { dataUpdatedAt: number; isFetching: boolean }): boolean {
  return !list.isFetching && list.dataUpdatedAt >= openedAt;
}

/**
 * Sets one invite's status in every loaded page, for the optimistic Accept /
 * Decline. Accepting puts you on the trip, so it can open too.
 */
export function setInviteStatus(
  data: NotificationPages | undefined,
  inviteId: string,
  status: TripInviteStatus,
): NotificationPages | undefined {
  if (!data?.pages.some((page) => page.items.some((n) => n.invite?.id === inviteId))) return data;
  return {
    ...data,
    pages: data.pages.map((page) =>
      page.items.some((n) => n.invite?.id === inviteId)
        ? {
            ...page,
            items: page.items.map((n) =>
              n.invite?.id === inviteId
                ? {
                    ...n,
                    invite: { ...n.invite, status },
                    trip: n.trip && status === 'accepted' ? { ...n.trip, canOpen: true } : n.trip,
                  }
                : n,
            ),
          }
        : page,
    ),
  };
}

export function findInviteStatus(data: NotificationPages | undefined, inviteId: string): TripInviteStatus | null {
  for (const page of data?.pages ?? []) {
    const match = page.items.find((n) => n.invite?.id === inviteId);
    if (match?.invite) return match.invite.status;
  }
  return null;
}

/**
 * The toast after a 409, from the invite's status once the list reloads. Still
 * pending means the conflict was something else (like a full trip), so the
 * server's message wins.
 */
export function conflictMessage(status: TripInviteStatus | null, serverMessage: string): string {
  switch (status) {
    case 'accepted':
      return 'You already joined this trip';
    case 'declined':
      return 'You already declined this invite';
    case 'pending':
      return serverMessage;
    default:
      return INVITE_STATE_TEXT.cancelled;
  }
}

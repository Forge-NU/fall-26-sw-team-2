// Logic for inviting people and the members sheet (#138 COLLAB-4), kept free
// of React Native so the node tests can import it.
import type { TripInviteResponse, TripMemberResponse } from 'shared-types';

import { MAX_TRIP_PEOPLE } from '@/api/collaboration';

/** What a person's row on the invite screen offers */
export type InviteRowState = 'invite' | 'invited' | 'member' | 'self';

/**
 * `self` for you (you can't invite yourself), `member` for someone already on
 * the trip, `invited` for someone with a pending invite, otherwise `invite`.
 */
export function inviteRowState(
  personId: string,
  myId: string,
  members: Pick<TripMemberResponse, 'id'>[],
  pending: Pick<TripInviteResponse, 'invitee'>[],
): InviteRowState {
  if (personId === myId) return 'self';
  if (members.some((member) => member.id === personId)) return 'member';
  if (pending.some((invite) => invite.invitee.id === personId)) return 'invited';
  return 'invite';
}

/** Members, the owner included, plus pending invites fill the trip's places */
export function isTripFull(memberCount: number, pendingCount: number): boolean {
  return memberCount + pendingCount >= MAX_TRIP_PEOPLE;
}

/** Adds a new invite to the cached list, newest first, without doubling it */
export function withInvite(
  pending: TripInviteResponse[] | undefined,
  invite: TripInviteResponse,
): TripInviteResponse[] {
  return [invite, ...(pending ?? []).filter((i) => i.id !== invite.id)];
}

/** Takes an invite out of the cached list, after it's cancelled */
export function withoutInvite(
  pending: TripInviteResponse[] | undefined,
  inviteId: string,
): TripInviteResponse[] {
  return (pending ?? []).filter((i) => i.id !== inviteId);
}

/** Takes someone out of the cached members, after they're removed or leave */
export function withoutMember(
  members: TripMemberResponse[] | undefined,
  userId: string,
): TripMemberResponse[] {
  return (members ?? []).filter((m) => m.id !== userId);
}

/**
 * The avatars the trip page's people line shows: the first `max` people (the
 * owner first, as the API orders them), and how many more there are.
 */
export function memberAvatars<T>(members: T[], max = 5): { shown: T[]; more: number } {
  return { shown: members.slice(0, max), more: Math.max(0, members.length - max) };
}

/** "1 person", "4 people" */
export function peopleLabel(count: number): string {
  return count === 1 ? '1 person' : `${count} people`;
}

/**
 * Puts one item back after its optimistic removal failed, where it was in
 * `previous`, without undoing anything else that changed since (another
 * cancel or removal that went through, an invite sent meanwhile).
 */
export function withRestored<T extends { id: string }>(
  current: T[] | undefined,
  previous: T[] | undefined,
  id: string,
): T[] {
  const list = current ?? [];
  const index = (previous ?? []).findIndex((item) => item.id === id);
  if (index === -1 || list.some((item) => item.id === id)) return list;
  const later = new Set(previous!.slice(index + 1).map((item) => item.id));
  const at = list.findIndex((item) => later.has(item.id));
  const item = previous![index];
  return at === -1 ? [...list, item] : [...list.slice(0, at), item, ...list.slice(at)];
}

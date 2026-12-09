import type { AvatarSize } from './avatar-tokens';
import { Palette } from './palette';

// The inbox and the header bell (NOTIF-01a to 03b, #169 REB-12)
export const NotificationTokens = {
  /** The bell's unread badge, including its white ring. None at 0, the count to 9, then "9+" */
  badgeSize: 20,
  badgeRing: 2,
  badgeOffset: 4,
  badgeBackground: Palette.coral500, // action/primary
  badgeRingColor: Palette.white,
  /** Inbox rows: Avatar 40 and a 16 state icon (NOTIF-02) */
  avatarSize: 'row' as AvatarSize,
  stateIconSize: 16,
  /** The dot on rows that were unread when the inbox opened */
  unreadDotSize: 10,
  unreadDot: Palette.coral500,
} as const;

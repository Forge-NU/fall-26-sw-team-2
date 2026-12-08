import type { UserSummary } from './index.js';

// Report and block (#176 SAFE-1)

export type ReportTargetType = 'post' | 'comment' | 'story' | 'user';

export type ReportReason =
  | 'spam'
  | 'harassment'
  | 'hate'
  | 'nudity'
  | 'violence'
  | 'self_harm'
  | 'impersonation'
  | 'other';

/** POST /api/reports */
export interface CreateReportRequest {
  targetType: ReportTargetType;
  targetId: string;
  reason: ReportReason;
  /** Up to 500 characters */
  details?: string;
}

/** GET /api/users/:userId/block-status */
export interface BlockStatus {
  /** Whether the signed-in user has blocked this user */
  isBlocked: boolean;
}

/** One row of GET /api/me/blocks */
export interface BlockedUser extends UserSummary {
  blockedAt: string;
}

export interface BlockedUsersResponse {
  items: BlockedUser[];
}

import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import type { ReportReason, ReportTargetType } from 'shared-types';
import { CharLength } from '../../common/char-length';
import { Trim } from '../../common/trim';

export const REPORT_TARGET_TYPES: readonly ReportTargetType[] = [
  'post',
  'comment',
  'story',
  'user',
];

export const REPORT_REASONS: readonly ReportReason[] = [
  'spam',
  'harassment',
  'hate',
  'nudity',
  'violence',
  'self_harm',
  'impersonation',
  'other',
];

export class CreateReportDto {
  @IsIn(REPORT_TARGET_TYPES)
  targetType: ReportTargetType;

  // A post, comment or story UUID, or a Clerk user id
  @IsString()
  @MaxLength(64)
  targetId: string;

  @IsIn(REPORT_REASONS)
  reason: ReportReason;

  @IsOptional()
  @Trim()
  @IsString()
  @CharLength(0, 500)
  details?: string;
}

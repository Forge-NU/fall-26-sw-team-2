import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateReportDto } from './dto/create-report.dto';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Stores a report for the team to review (docs/process/moderation.md).
   * The target must exist. Reporting the same thing again while the first
   * report is open doesn't add a row.
   */
  async create(reporterId: string, dto: CreateReportDto): Promise<void> {
    if (!(await this.targetExists(dto.targetType, dto.targetId))) {
      throw new NotFoundException('Nothing to report');
    }
    const open = await this.prisma.report.findFirst({
      where: {
        reporterId,
        targetType: dto.targetType,
        targetId: dto.targetId,
        resolvedAt: null,
      },
      select: { id: true },
    });
    if (open) return;
    await this.prisma.report.create({
      data: {
        reporterId,
        targetType: dto.targetType,
        targetId: dto.targetId,
        reason: dto.reason,
        details: dto.details || null,
      },
    });
  }

  private async targetExists(
    type: CreateReportDto['targetType'],
    id: string,
  ): Promise<boolean> {
    const select = { id: true } as const;
    if (type === 'user') {
      return (
        (await this.prisma.user.findUnique({ where: { id }, select })) !== null
      );
    }
    // Content ids are UUIDs; anything else would make Postgres throw
    if (!UUID.test(id)) return false;
    if (type === 'post') {
      return (
        (await this.prisma.post.findUnique({ where: { id }, select })) !== null
      );
    }
    if (type === 'comment') {
      return (
        (await this.prisma.comment.findUnique({ where: { id }, select })) !==
        null
      );
    }
    return (
      (await this.prisma.story.findUnique({ where: { id }, select })) !== null
    );
  }
}

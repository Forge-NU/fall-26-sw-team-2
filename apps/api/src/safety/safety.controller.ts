import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import type { BlockStatus, BlockedUsersResponse } from 'shared-types';
import { ClerkAuthGuard } from '../auth/clerk-auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import { UserThrottlerGuard } from '../common/throttling/user-throttler.guard';
import { PerMinute, WRITES_PER_MINUTE } from '../common/throttling/throttle';
import { BlocksService } from './blocks.service';
import { ReportsService } from './reports.service';
import { CreateReportDto } from './dto/create-report.dto';

const REPORTS_PER_MINUTE = 10;

// Report and block (#176 SAFE-1)
@Controller()
@UseGuards(ClerkAuthGuard, UserThrottlerGuard)
export class SafetyController {
  constructor(
    private readonly blocks: BlocksService,
    private readonly reports: ReportsService,
  ) {}

  @Get('me/blocks')
  listBlocks(@CurrentUser() userId: string): Promise<BlockedUsersResponse> {
    return this.blocks.list(userId);
  }

  @Post('users/:userId/block')
  @PerMinute(WRITES_PER_MINUTE)
  @HttpCode(204)
  async block(
    @CurrentUser() userId: string,
    @Param('userId') targetId: string,
  ): Promise<void> {
    await this.blocks.block(userId, targetId);
  }

  @Delete('users/:userId/block')
  @HttpCode(204)
  async unblock(
    @CurrentUser() userId: string,
    @Param('userId') targetId: string,
  ): Promise<void> {
    await this.blocks.unblock(userId, targetId);
  }

  @Get('users/:userId/block-status')
  blockStatus(
    @CurrentUser() userId: string,
    @Param('userId') targetId: string,
  ): Promise<BlockStatus> {
    return this.blocks.status(userId, targetId);
  }

  // Reports are read by a person, so a flood would bury real ones
  @Post('reports')
  @PerMinute(REPORTS_PER_MINUTE)
  @HttpCode(204)
  async report(
    @CurrentUser() userId: string,
    @Body() dto: CreateReportDto,
  ): Promise<void> {
    await this.reports.create(userId, dto);
  }
}

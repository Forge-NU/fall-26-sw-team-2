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
import { BlocksService } from './blocks.service';
import { ReportsService } from './reports.service';
import { CreateReportDto } from './dto/create-report.dto';

// Report and block (#176 SAFE-1)
@Controller()
@UseGuards(ClerkAuthGuard)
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

  @Post('reports')
  @HttpCode(204)
  async report(
    @CurrentUser() userId: string,
    @Body() dto: CreateReportDto,
  ): Promise<void> {
    await this.reports.create(userId, dto);
  }
}

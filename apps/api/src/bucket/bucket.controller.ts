import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { ClerkAuthGuard } from '../auth/clerk-auth.guard';
import { UserThrottlerGuard } from '../common/throttling/user-throttler.guard';
import { PerMinute, WRITES_PER_MINUTE } from '../common/throttling/throttle';
import { CurrentUser } from '../auth/current-user.decorator';
import { PaginationQueryDto } from '../common/pagination';
import { BucketService } from './bucket.service';
import {
  CreateBucketItemDto,
  UpdateBucketItemDto,
} from './dto/bucket-item.dto';

// Trip buckets (#136 BUCKET-1). Endpoints and errors:
// docs/architecture/shared-trips.md.
@Controller()
@UseGuards(ClerkAuthGuard, UserThrottlerGuard)
export class BucketController {
  constructor(private readonly bucketService: BucketService) {}

  @Get('trips/:id/bucket')
  list(
    @CurrentUser() userId: string,
    @Param('id', ParseUUIDPipe) tripId: string,
    @Query() query: PaginationQueryDto,
  ) {
    return this.bucketService.list(userId, tripId, query);
  }

  // 201 with the new item, or 200 with the one already there for the place
  @PerMinute(WRITES_PER_MINUTE)
  @Post('trips/:id/bucket')
  async add(
    @CurrentUser() userId: string,
    @Param('id', ParseUUIDPipe) tripId: string,
    @Body() dto: CreateBucketItemDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { item, created } = await this.bucketService.add(
      userId,
      tripId,
      dto.locationId,
      dto.note,
    );
    res.status(created ? 201 : 200);
    return item;
  }

  @Patch('bucket-items/:id')
  update(
    @CurrentUser() userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateBucketItemDto,
  ) {
    return this.bucketService.updateNote(userId, id, dto.note);
  }

  @Delete('bucket-items/:id')
  @HttpCode(204)
  remove(
    @CurrentUser() userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.bucketService.remove(userId, id);
  }

  @Get('locations/:id/saved-in')
  savedIn(
    @CurrentUser() userId: string,
    @Param('id', ParseUUIDPipe) locationId: string,
  ) {
    return this.bucketService.savedIn(userId, locationId);
  }
}

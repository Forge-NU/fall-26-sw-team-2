import {
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ClerkAuthGuard } from '../auth/clerk-auth.guard';
import { UserThrottlerGuard } from '../common/throttling/user-throttler.guard';
import { PerMinute, WRITES_PER_MINUTE } from '../common/throttling/throttle';
import { CurrentUser } from '../auth/current-user.decorator';
import { LikesService } from './likes.service';
import { PaginationQueryDto } from '../common/pagination';

@Controller('posts/:id')
@UseGuards(ClerkAuthGuard, UserThrottlerGuard)
export class LikesController {
  constructor(private readonly likesService: LikesService) {}

  @PerMinute(WRITES_PER_MINUTE)
  @Post('like')
  @HttpCode(200)
  like(@CurrentUser() userId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.likesService.like(userId, id);
  }

  @Delete('like')
  unlike(
    @CurrentUser() userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.likesService.unlike(userId, id);
  }

  @Get('likes')
  listLikers(
    @CurrentUser() userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: PaginationQueryDto,
  ) {
    return this.likesService.listLikers(userId, id, query);
  }
}

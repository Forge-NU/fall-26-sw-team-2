import {
  Controller,
  Delete,
  HttpCode,
  Get,
  Query,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ClerkAuthGuard } from '../auth/clerk-auth.guard';
import { UserThrottlerGuard } from '../common/throttling/user-throttler.guard';
import { PerMinute, WRITES_PER_MINUTE } from '../common/throttling/throttle';
import { CurrentUser } from '../auth/current-user.decorator';
import { PaginationQueryDto } from '../common/pagination';
import { SavesService } from './saves.service';

// GET /api/me/saved/trips and /api/me/saved/posts are in TripsController and
// PostsController.
@Controller()
@UseGuards(ClerkAuthGuard, UserThrottlerGuard)
export class SavesController {
  constructor(private readonly savesService: SavesService) {}

  @PerMinute(WRITES_PER_MINUTE)
  @Post('locations/:id/save')
  @HttpCode(200)
  savePlace(
    @CurrentUser() userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.savesService.savePlace(userId, id);
  }

  @Delete('locations/:id/save')
  unsavePlace(
    @CurrentUser() userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.savesService.unsavePlace(userId, id);
  }

  @Get('me/saved/places')
  listSavedPlaces(
    @CurrentUser() userId: string,
    @Query() query: PaginationQueryDto,
  ) {
    return this.savesService.listSavedPlaces(userId, query);
  }

  @PerMinute(WRITES_PER_MINUTE)
  @Post('trips/:id/save')
  @HttpCode(200)
  saveTrip(
    @CurrentUser() userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.savesService.saveTrip(userId, id);
  }

  @Delete('trips/:id/save')
  unsaveTrip(
    @CurrentUser() userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.savesService.unsaveTrip(userId, id);
  }

  @PerMinute(WRITES_PER_MINUTE)
  @Post('posts/:id/save')
  @HttpCode(200)
  savePost(
    @CurrentUser() userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.savesService.savePost(userId, id);
  }

  @Delete('posts/:id/save')
  unsavePost(
    @CurrentUser() userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.savesService.unsavePost(userId, id);
  }
}

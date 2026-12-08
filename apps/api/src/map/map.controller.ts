import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ClerkAuthGuard } from '../auth/clerk-auth.guard';
import { UserThrottlerGuard } from '../common/throttling/user-throttler.guard';
import { PerMinute, SEARCH_PER_MINUTE } from '../common/throttling/throttle';
import { CurrentUser } from '../auth/current-user.decorator';
import { MapService } from './map.service';
import {
  LocationFilterQueryDto,
  LocationListQueryDto,
  LocationLookupQueryDto,
  LocationPeopleQueryDto,
  MapPinsQueryDto,
} from './dto/map-query.dto';

// The map and location pages (MAP-2 #46, docs/architecture/map.md).
// POST /api/locations/resolve stays in LocationsController.
@Controller()
@UseGuards(ClerkAuthGuard, UserThrottlerGuard)
@PerMinute(SEARCH_PER_MINUTE)
export class MapController {
  constructor(private readonly mapService: MapService) {}

  @Get('map/pins')
  pins(@CurrentUser() userId: string, @Query() query: MapPinsQueryDto) {
    return this.mapService.pins(userId, query);
  }

  // Before locations/:id, so "lookup" isn't read as an id
  @Get('locations/lookup')
  lookup(
    @CurrentUser() userId: string,
    @Query() query: LocationLookupQueryDto,
  ) {
    return this.mapService.lookup(userId, query.placeId, query);
  }

  @Get('locations/:id')
  detail(
    @CurrentUser() userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: LocationFilterQueryDto,
  ) {
    return this.mapService.detail(userId, id, query);
  }

  @Get('locations/:id/posts')
  listPosts(
    @CurrentUser() userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: LocationListQueryDto,
  ) {
    return this.mapService.listPosts(userId, id, query);
  }

  @Get('locations/:id/trips')
  listTrips(
    @CurrentUser() userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: LocationListQueryDto,
  ) {
    return this.mapService.listTrips(userId, id, query);
  }

  // The place sheet's photos and people (MAP-3 #47)
  @Get('locations/:id/photos')
  photos(
    @CurrentUser() userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: LocationFilterQueryDto,
  ) {
    return this.mapService.photos(userId, id, query);
  }

  @Get('locations/:id/people')
  people(
    @CurrentUser() userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: LocationPeopleQueryDto,
  ) {
    return this.mapService.people(userId, id, query);
  }
}

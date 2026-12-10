import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import type {
  GeocodeResponse,
  PlaceSuggestion,
  ProviderPlace,
} from 'shared-types';
import { ClerkAuthGuard } from '../auth/clerk-auth.guard';
import { UserThrottlerGuard } from '../common/throttling/user-throttler.guard';
import { PerMinute, PLACES_PER_MINUTE } from '../common/throttling/throttle';
import {
  GeocodeQueryDto,
  PlaceAutocompleteQueryDto,
  PlaceCategoryQueryDto,
  PlaceDetailsQueryDto,
} from './dto/places-query.dto';
import { PlacesService } from './places.service';

// Signed in only, so the Google and Geoapify quotas are spent on Yuji's
// users (LOC-4 #217, LOC-6 #261)
@Controller('places')
@UseGuards(ClerkAuthGuard, UserThrottlerGuard)
@PerMinute(PLACES_PER_MINUTE)
export class PlacesController {
  constructor(private readonly placesService: PlacesService) {}

  @Get('autocomplete')
  autocomplete(
    @Query() query: PlaceAutocompleteQueryDto,
  ): Promise<PlaceSuggestion[]> {
    return this.placesService.autocomplete(query);
  }

  @Get('details')
  details(@Query() query: PlaceDetailsQueryDto): Promise<ProviderPlace> {
    return this.placesService.details(query.id, query.sessionToken);
  }

  @Get('category')
  category(@Query() query: PlaceCategoryQueryDto): Promise<ProviderPlace[]> {
    return this.placesService.category(query);
  }

  @Get('geocode')
  geocode(@Query() query: GeocodeQueryDto): Promise<GeocodeResponse> {
    return this.placesService.geocode(query.q);
  }
}

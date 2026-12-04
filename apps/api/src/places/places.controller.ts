import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import type {
  GeocodeResponse,
  PlaceSuggestion,
  ProviderPlace,
} from 'shared-types';
import { ClerkAuthGuard } from '../auth/clerk-auth.guard';
import {
  GeocodeQueryDto,
  PlaceAutocompleteQueryDto,
  PlaceCategoryQueryDto,
  PlaceDetailsQueryDto,
} from './dto/places-query.dto';
import { PlacesService } from './places.service';

// Signed in only, so the Geoapify quota is spent on Yuji's users (LOC-4 #217)
@Controller('places')
@UseGuards(ClerkAuthGuard)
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
    return this.placesService.details(query.id);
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

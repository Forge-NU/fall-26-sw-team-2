import { Module } from '@nestjs/common';
import { GeoapifyClient } from './geoapify.client';
import { GooglePlacesClient } from './google-places.client';
import { PlacesController } from './places.controller';
import { PlacesService } from './places.service';

@Module({
  controllers: [PlacesController],
  providers: [GeoapifyClient, GooglePlacesClient, PlacesService],
  exports: [PlacesService],
})
export class PlacesModule {}

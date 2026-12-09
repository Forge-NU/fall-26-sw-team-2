import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import {
  GooglePlaceNamesInterceptor,
  GooglePlaceNamesService,
} from './google-names';
import { LocationsController } from './locations.controller';
import { LocationsService } from './locations.service';
import { PrismaModule } from '../prisma/prisma.module';
import { PlacesModule } from '../places/places.module';

@Module({
  imports: [PrismaModule, PlacesModule],
  controllers: [LocationsController],
  providers: [
    LocationsService,
    GooglePlaceNamesService,
    // Every response's Google places get their live names (LOC-8 #263)
    { provide: APP_INTERCEPTOR, useClass: GooglePlaceNamesInterceptor },
  ],
})
export class LocationsModule {}

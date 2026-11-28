import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { StorageModule } from '../storage/storage.module';
import { TripsController } from './trips.controller';
import { TripsService } from './trips.service';
import { TripMembersService } from './trip-members.service';

@Module({
  imports: [PrismaModule, StorageModule],
  controllers: [TripsController],
  providers: [TripsService, TripMembersService],
  exports: [TripsService],
})
export class TripsModule {}

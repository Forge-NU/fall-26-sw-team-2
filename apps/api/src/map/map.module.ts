import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { PostsModule } from '../posts/posts.module';
import { StorageModule } from '../storage/storage.module';
import { TripsModule } from '../trips/trips.module';
import { MapController } from './map.controller';
import { MapService } from './map.service';

@Module({
  imports: [PrismaModule, PostsModule, StorageModule, TripsModule],
  controllers: [MapController],
  providers: [MapService],
})
export class MapModule {}

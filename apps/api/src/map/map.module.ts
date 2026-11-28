import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { PostsModule } from '../posts/posts.module';
import { TripsModule } from '../trips/trips.module';
import { MapController } from './map.controller';
import { MapService } from './map.service';

@Module({
  imports: [PrismaModule, PostsModule, TripsModule],
  controllers: [MapController],
  providers: [MapService],
})
export class MapModule {}

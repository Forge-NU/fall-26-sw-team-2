import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { StorageModule } from '../storage/storage.module';
import { BucketController } from './bucket.controller';
import { BucketService } from './bucket.service';

@Module({
  imports: [PrismaModule, StorageModule],
  controllers: [BucketController],
  providers: [BucketService],
})
export class BucketModule {}

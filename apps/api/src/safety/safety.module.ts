import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { StorageModule } from '../storage/storage.module';
import { SafetyController } from './safety.controller';
import { BlocksService } from './blocks.service';
import { ReportsService } from './reports.service';

@Module({
  imports: [PrismaModule, StorageModule],
  controllers: [SafetyController],
  providers: [BlocksService, ReportsService],
  exports: [BlocksService],
})
export class SafetyModule {}

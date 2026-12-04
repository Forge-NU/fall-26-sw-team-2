import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module';
import { PrismaModule } from '../prisma/prisma.module';
import { StorageModule } from '../storage/storage.module';
import { InvitesController } from './invites.controller';
import { InvitesService } from './invites.service';
import { TripInvitesController } from './trip-invites.controller';

@Module({
  imports: [PrismaModule, StorageModule, NotificationsModule],
  controllers: [InvitesController, TripInvitesController],
  providers: [InvitesService],
})
export class InvitesModule {}

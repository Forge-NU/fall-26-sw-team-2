import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { NotificationsService } from './notifications.service';

const tripId = '11111111-1111-4111-8111-111111111111';
const inviteId = '22222222-2222-4222-8222-222222222222';

describe('NotificationsService.create', () => {
  const service = new NotificationsService(
    {} as PrismaService,
    {} as StorageService,
  );
  const tx = { notification: { create: jest.fn() } };
  const client = tx as unknown as Prisma.TransactionClient;

  beforeEach(() => jest.clearAllMocks());

  it('writes the notification through the given transaction', async () => {
    await service.create(client, {
      recipientId: 'user_invitee',
      actorId: 'user_owner',
      type: 'trip_invite',
      tripId,
      inviteId,
    });

    expect(tx.notification.create).toHaveBeenCalledTimes(1);
    expect(tx.notification.create).toHaveBeenCalledWith({
      data: {
        recipientId: 'user_invitee',
        actorId: 'user_owner',
        type: 'trip_invite',
        tripId,
        inviteId,
      },
    });
  });

  it('skips notifying you about your own action', async () => {
    await service.create(client, {
      recipientId: 'user_owner',
      actorId: 'user_owner',
      type: 'trip_invite_accepted',
      tripId,
    });

    expect(tx.notification.create).not.toHaveBeenCalled();
  });
});

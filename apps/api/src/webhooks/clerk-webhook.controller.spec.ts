import {
  BadRequestException,
  InternalServerErrorException,
} from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import type { Request } from 'express';
import { verifyWebhook } from '@clerk/backend/webhooks';
import { ClerkWebhookController } from './clerk-webhook.controller';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';

jest.mock('@clerk/backend/webhooks', () => ({
  verifyWebhook: jest.fn(),
}));

describe('ClerkWebhookController', () => {
  const mockVerifyWebhook = verifyWebhook as jest.Mock;

  const mockPrismaService = {
    user: {
      upsert: jest.fn(),
      deleteMany: jest.fn(),
    },
    postMedia: {
      findMany: jest.fn(),
    },
    story: {
      findMany: jest.fn(),
    },
    post: { groupBy: jest.fn() },
    location: { deleteMany: jest.fn() },
    pendingMediaDeletion: { upsert: jest.fn(), deleteMany: jest.fn() },
    $queryRaw: jest.fn(),
    $executeRaw: jest.fn(),
    // Runs the callback against this same mock, like an interactive transaction.
    $transaction: jest.fn(
      (callback: (tx: unknown) => Promise<unknown>): Promise<unknown> =>
        callback(mockPrismaService),
    ),
  };

  const mockStorageService = {
    deleteObjectsStrict: jest.fn(),
    listKeys: jest.fn(),
  };

  const request = {
    protocol: 'https',
    get: jest.fn().mockReturnValue('example.test'),
    originalUrl: '/api/webhooks/clerk',
    method: 'POST',
    headers: {},
    rawBody: Buffer.from('{}'),
  } as unknown as RawBodyRequest<Request>;

  const clerkUser = {
    id: 'user_123',
    first_name: null,
    last_name: null,
    image_url: 'https://example.com/avatar.png',
    primary_email_address_id: 'email_123',
    email_addresses: [{ id: 'email_123', email_address: 'test@example.com' }],
  };

  let controller: ClerkWebhookController;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env['CLERK_WEBHOOK_SIGNING_SECRET'] = 'whsec_test';
    mockPrismaService.postMedia.findMany.mockResolvedValue([]);
    mockPrismaService.story.findMany.mockResolvedValue([]);
    mockStorageService.listKeys.mockResolvedValue([]);
    mockPrismaService.post.groupBy.mockResolvedValue([]);
    controller = new ClerkWebhookController(
      mockPrismaService as unknown as PrismaService,
      mockStorageService as unknown as StorageService,
    );
  });

  it('creates a user row with no username on user.created', async () => {
    mockVerifyWebhook.mockResolvedValue({
      type: 'user.created',
      data: clerkUser,
    });

    await expect(controller.receive(request)).resolves.toEqual({
      received: true,
    });

    expect(mockPrismaService.user.upsert).toHaveBeenCalledWith({
      where: { id: 'user_123' },
      create: {
        id: 'user_123',
        email: 'test@example.com',
        firstName: '',
        lastName: '',
        username: null,
        avatarUrl: 'https://example.com/avatar.png',
      },
      update: {
        email: 'test@example.com',
      },
    });
  });

  it('does not overwrite onboarding fields when the event is retried', async () => {
    mockVerifyWebhook.mockResolvedValue({
      type: 'user.created',
      data: clerkUser,
    });

    await controller.receive(request);

    const [{ update }] = mockPrismaService.user.upsert.mock.calls[0] as [
      { update: Record<string, unknown> },
    ];
    expect(update).not.toHaveProperty('username');
    expect(update).not.toHaveProperty('firstName');
  });

  it('deletes the row, then everything under the S3 prefix, on user.deleted', async () => {
    mockVerifyWebhook.mockResolvedValue({
      type: 'user.deleted',
      data: { id: 'user_123', deleted: true },
    });
    const order: string[] = [];
    mockPrismaService.user.deleteMany.mockImplementation(() => {
      order.push('rows');
      return Promise.resolve({ count: 1 });
    });
    mockStorageService.listKeys.mockResolvedValue([
      'users/user_123/posts/a.jpg',
      'users/user_123/avatars/c.jpg',
    ]);
    mockStorageService.deleteObjectsStrict.mockImplementation(() => {
      order.push('s3');
      return Promise.resolve();
    });

    await controller.receive(request);

    expect(mockPrismaService.pendingMediaDeletion.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ where: { prefix: 'users/user_123/' } }),
    );
    expect(mockStorageService.listKeys).toHaveBeenCalledWith('users/user_123/');
    expect(mockStorageService.deleteObjectsStrict).toHaveBeenCalledWith([
      'users/user_123/posts/a.jpg',
      'users/user_123/avatars/c.jpg',
    ]);
    expect(order).toEqual(['rows', 's3']);
  });

  it('leaves the photos if the row delete fails on user.deleted (#185)', async () => {
    mockVerifyWebhook.mockResolvedValue({
      type: 'user.deleted',
      data: { id: 'user_123', deleted: true },
    });
    mockPrismaService.user.deleteMany.mockRejectedValueOnce(
      new Error('Transaction timed out'),
    );

    await expect(controller.receive(request)).rejects.toThrow(
      'Transaction timed out',
    );
    expect(mockStorageService.deleteObjectsStrict).not.toHaveBeenCalled();
  });

  it('recomputes the places their posts rated on user.deleted', async () => {
    mockVerifyWebhook.mockResolvedValue({
      type: 'user.deleted',
      data: { id: 'user_123', deleted: true },
    });
    mockPrismaService.post.groupBy.mockResolvedValue([
      { locationId: 'loc_b' },
      { locationId: 'loc_a' },
    ]);

    await controller.receive(request);

    expect(mockPrismaService.post.groupBy).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          trip: { ownerId: 'user_123' },
        }) as unknown,
      }),
    );
    expect(mockPrismaService.$executeRaw.mock.calls[0]).toContainEqual([
      'loc_a',
      'loc_b',
    ]);
  });

  it('ignores unrelated events', async () => {
    mockVerifyWebhook.mockResolvedValue({
      type: 'session.created',
      data: {},
    });

    await expect(controller.receive(request)).resolves.toEqual({
      received: true,
    });

    expect(mockPrismaService.user.upsert).not.toHaveBeenCalled();
    expect(mockPrismaService.user.deleteMany).not.toHaveBeenCalled();
  });

  it('rejects an invalid signature', async () => {
    mockVerifyWebhook.mockRejectedValue(new Error('bad signature'));

    await expect(controller.receive(request)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(mockPrismaService.user.upsert).not.toHaveBeenCalled();
  });

  it('fails when the signing secret is not configured', async () => {
    delete process.env['CLERK_WEBHOOK_SIGNING_SECRET'];

    await expect(controller.receive(request)).rejects.toBeInstanceOf(
      InternalServerErrorException,
    );
  });
});

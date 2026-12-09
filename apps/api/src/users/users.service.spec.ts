import {
  BadRequestException,
  ConflictException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { UsersService } from './users.service';
import { decodeCursor, encodeCursor } from '../common/pagination';
import { notBlockedWith } from '../common/blocks';

const mockGetClerkUser = jest.fn<Promise<unknown>, [string]>();

const mockDeleteClerkUser = jest.fn<Promise<void>, [string]>(() =>
  Promise.resolve(),
);

const mockUpdateClerkUser = jest.fn<Promise<unknown>, [string, unknown]>();

jest.mock('../auth/clerk.client', () => ({
  clerkClient: {
    users: {
      deleteUser: async (userId: string): Promise<void> => {
        await mockDeleteClerkUser(userId);
      },
      getUser: (userId: string): Promise<unknown> => mockGetClerkUser(userId),
      updateUser: (userId: string, params: unknown): Promise<unknown> =>
        mockUpdateClerkUser(userId, params),
    },
  },
}));

const mockRevokeApple = jest.fn<Promise<string>, [unknown]>(() =>
  Promise.resolve('revoked'),
);

jest.mock('./apple-revoke', () => ({
  ...jest.requireActual<typeof import('./apple-revoke')>('./apple-revoke'),
  appleRevokeConfig: () => ({
    teamId: 'TEAM',
    keyId: 'KEY',
    privateKey: 'pem',
    clientId: 'com.forgenu.yuji',
  }),
  revokeAppleSignIn: (args: unknown) => mockRevokeApple(args),
}));

describe('UsersService', () => {
  let service: UsersService;

  const mockPrismaService = {
    user: {
      findUnique: jest.fn(),
      create: jest.fn(),
      upsert: jest.fn(),
      update: jest.fn(),
      deleteMany: jest.fn(),
      findMany: jest.fn(),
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
    deleteObjects: jest.fn(),
    deleteObjectsStrict: jest.fn(),
    listKeys: jest.fn(),
  };

  const mockUser = {
    id: 'user_123',
    email: 'test@example.com',
    firstName: 'Test',
    lastName: 'User',
    username: 'testuser',
    avatarUrl: null,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockDeleteClerkUser.mockResolvedValue(undefined);
    mockUpdateClerkUser.mockResolvedValue({});
    mockPrismaService.post.groupBy.mockResolvedValue([]);
    mockPrismaService.postMedia.findMany.mockResolvedValue([]);
    mockPrismaService.story.findMany.mockResolvedValue([]);
    mockStorageService.listKeys.mockResolvedValue([]);
    mockStorageService.deleteObjectsStrict.mockResolvedValue(undefined);
    service = new UsersService(
      mockPrismaService as unknown as PrismaService,
      mockStorageService as unknown as StorageService,
    );
  });

  describe('findById', () => {
    it('returns a user when one exists', async () => {
      mockPrismaService.user.findUnique.mockResolvedValue(mockUser);

      await expect(service.findById('user_123')).resolves.toEqual(mockUser);

      expect(mockPrismaService.user.findUnique).toHaveBeenCalledWith({
        where: { id: 'user_123' },
      });
    });

    it('returns null when the user does not exist', async () => {
      mockPrismaService.user.findUnique.mockResolvedValue(null);

      await expect(service.findById('missing_user')).resolves.toBeNull();
    });
  });

  describe('create', () => {
    it('creates and returns a user', async () => {
      mockPrismaService.user.create.mockResolvedValue(mockUser);

      const userData = {
        id: 'user_123',
        email: 'test@example.com',
        firstName: 'Test',
        lastName: 'User',
        username: 'testuser',
        avatarUrl: undefined,
      };

      await expect(service.create(userData)).resolves.toEqual(mockUser);

      expect(mockPrismaService.user.create).toHaveBeenCalledWith({
        data: userData,
      });
    });
  });

  describe('createProfile', () => {
    const profileData = {
      firstName: 'Test',
      lastName: 'User',
      username: 'testuser',
    };

    const clerkUser = {
      id: 'user_123',
      primaryEmailAddressId: 'email_123',
      emailAddresses: [
        {
          id: 'email_123',
          emailAddress: 'test@example.com',
        },
      ],
      imageUrl: 'https://example.com/avatar.png',
    };

    it('creates a profile using the authenticated Clerk user', async () => {
      mockGetClerkUser.mockResolvedValue(clerkUser);
      mockPrismaService.user.upsert.mockResolvedValue(mockUser);

      await expect(
        service.createProfile('user_123', profileData),
      ).resolves.toEqual(mockUser);

      expect(mockGetClerkUser).toHaveBeenCalledWith('user_123');
      expect(mockPrismaService.user.upsert).toHaveBeenCalledWith({
        where: { id: 'user_123' },
        create: {
          id: 'user_123',
          email: 'test@example.com',
          firstName: 'Test',
          lastName: 'User',
          username: 'testuser',
          avatarUrl: 'https://example.com/avatar.png',
        },
        update: {
          firstName: 'Test',
          lastName: 'User',
          username: 'testuser',
        },
      });
    });

    it('stores the username lowercase', async () => {
      mockGetClerkUser.mockResolvedValue(clerkUser);
      mockPrismaService.user.upsert.mockResolvedValue(mockUser);

      await service.createProfile('user_123', {
        ...profileData,
        username: ' Christian ',
      });

      const [{ create, update }] = mockPrismaService.user.upsert.mock
        .calls[0] as [
        { create: { username: string }; update: { username: string } },
      ];
      expect(create.username).toBe('christian');
      expect(update.username).toBe('christian');
    });

    it('allows accounts without a primary email (phone sign-up)', async () => {
      mockGetClerkUser.mockResolvedValue({
        ...clerkUser,
        primaryEmailAddressId: null,
      });
      mockPrismaService.user.upsert.mockResolvedValue(mockUser);

      await service.createProfile('user_123', profileData);

      const [{ create }] = mockPrismaService.user.upsert.mock.calls[0] as [
        { create: { email: string | null } },
      ];
      expect(create.email).toBeNull();
    });

    it('throws ConflictException when the username is taken', async () => {
      mockGetClerkUser.mockResolvedValue(clerkUser);
      mockPrismaService.user.upsert.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
          code: 'P2002',
          clientVersion: 'test',
        }),
      );

      await expect(
        service.createProfile('user_123', profileData),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('createProfile Clerk sync', () => {
    const profileData = {
      firstName: 'Test',
      lastName: 'User',
      username: 'TestUser',
    };

    beforeEach(() => {
      mockGetClerkUser.mockResolvedValue({
        id: 'user_123',
        primaryEmailAddressId: null,
        emailAddresses: [],
        imageUrl: '',
      });
      mockPrismaService.user.upsert.mockResolvedValue(mockUser);
    });

    it('copies the lowercased username to Clerk for sign-in', async () => {
      await service.createProfile('user_123', profileData);

      expect(mockUpdateClerkUser).toHaveBeenCalledWith('user_123', {
        username: 'testuser',
      });
    });

    it('throws ConflictException when Clerk already has the username', async () => {
      mockUpdateClerkUser.mockRejectedValue({
        errors: [{ code: 'form_identifier_exists' }],
      });

      await expect(
        service.createProfile('user_123', profileData),
      ).rejects.toThrow(ConflictException);
    });

    it('throws BadRequestException when Clerk rejects the format', async () => {
      mockUpdateClerkUser.mockRejectedValue({
        errors: [
          {
            code: 'form_username_invalid_length',
            longMessage: 'Too short',
          },
        ],
      });

      await expect(
        service.createProfile('user_123', profileData),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('findByUsername', () => {
    it('looks up the lowercased username', async () => {
      mockPrismaService.user.findUnique.mockResolvedValue(mockUser);

      await expect(service.findByUsername('TestUser')).resolves.toEqual(
        mockUser,
      );

      expect(mockPrismaService.user.findUnique).toHaveBeenCalledWith({
        where: { username: 'testuser' },
      });
    });
  });

  describe('isUsernameAvailable', () => {
    it('returns false when any capitalization is taken', async () => {
      mockPrismaService.user.findUnique.mockResolvedValue({ id: 'user_123' });

      await expect(service.isUsernameAvailable('TESTUSER')).resolves.toBe(
        false,
      );

      expect(mockPrismaService.user.findUnique).toHaveBeenCalledWith({
        where: { username: 'testuser' },
        select: { id: true },
      });
    });

    it('returns true when the username is free', async () => {
      mockPrismaService.user.findUnique.mockResolvedValue(null);

      await expect(service.isUsernameAvailable('newname')).resolves.toBe(true);
    });
  });

  describe('update', () => {
    it('updates and returns a user', async () => {
      const updatedUser = { ...mockUser, username: 'updateduser' };
      mockPrismaService.user.update.mockResolvedValue(updatedUser);

      await expect(
        service.update('user_123', { username: 'updateduser' }),
      ).resolves.toEqual(updatedUser);

      expect(mockPrismaService.user.update).toHaveBeenCalledWith({
        where: { id: 'user_123' },
        data: { username: 'updateduser' },
      });
    });

    it('copies a changed username to Clerk', async () => {
      mockPrismaService.user.update.mockResolvedValue(mockUser);

      await service.update('user_123', { username: 'NewName' });

      expect(mockUpdateClerkUser).toHaveBeenCalledWith('user_123', {
        username: 'newname',
      });
    });

    it('does not call Clerk when the username is unchanged', async () => {
      mockPrismaService.user.update.mockResolvedValue(mockUser);

      await service.update('user_123', { firstName: 'New' });

      expect(mockUpdateClerkUser).not.toHaveBeenCalled();
    });

    it('saves an avatar key from your own uploads', async () => {
      const avatarKey =
        'users/user_123/avatars/0f8b6c3e-1d2a-4b5c-9e7f-123456789abc.jpg';
      mockPrismaService.user.update.mockResolvedValue(mockUser);

      await service.update('user_123', { firstName: 'Ada', avatarKey });

      expect(mockPrismaService.user.update).toHaveBeenCalledWith({
        where: { id: 'user_123' },
        data: { firstName: 'Ada', avatarUrl: avatarKey },
      });
    });

    it('clears the avatar when avatarKey is null', async () => {
      mockPrismaService.user.update.mockResolvedValue(mockUser);

      await service.update('user_123', { avatarKey: null });

      expect(mockPrismaService.user.update).toHaveBeenCalledWith({
        where: { id: 'user_123' },
        data: { avatarUrl: null },
      });
    });

    it('deletes the uploaded avatar it replaces', async () => {
      const oldKey =
        'users/user_123/avatars/11111111-1d2a-4b5c-9e7f-123456789abc.jpg';
      const newKey =
        'users/user_123/avatars/22222222-1d2a-4b5c-9e7f-123456789abc.jpg';
      mockPrismaService.user.findUnique.mockResolvedValue({
        avatarUrl: oldKey,
      });
      mockPrismaService.user.update.mockResolvedValue({
        ...mockUser,
        avatarUrl: newKey,
      });

      await service.update('user_123', { avatarKey: newKey });

      expect(mockStorageService.deleteObjects).toHaveBeenCalledWith([oldKey]);
    });

    it('leaves a Clerk image URL alone when the avatar changes', async () => {
      mockPrismaService.user.findUnique.mockResolvedValue({
        avatarUrl: 'https://img.clerk.com/abc',
      });
      mockPrismaService.user.update.mockResolvedValue(mockUser);

      await service.update('user_123', { avatarKey: null });

      expect(mockStorageService.deleteObjects).not.toHaveBeenCalled();
    });

    it.each([
      'users/someone_else/avatars/0f8b6c3e-1d2a-4b5c-9e7f-123456789abc.jpg',
      'users/user_123/posts/0f8b6c3e-1d2a-4b5c-9e7f-123456789abc.jpg',
      'https://example.com/me.jpg',
      '',
    ])('rejects %s as an avatarKey', async (avatarKey) => {
      await expect(service.update('user_123', { avatarKey })).rejects.toThrow(
        BadRequestException,
      );
      expect(mockPrismaService.user.update).not.toHaveBeenCalled();
    });

    it('throws ConflictException when the username is already in use', async () => {
      const prismaError = new Prisma.PrismaClientKnownRequestError(
        'Unique constraint failed',
        {
          code: 'P2002',
          clientVersion: 'test',
        },
      );

      mockPrismaService.user.update.mockRejectedValue(prismaError);

      await expect(
        service.update('user_123', { username: 'taken' }),
      ).rejects.toThrow(ConflictException);
    });

    it('throws NotFoundException when the user does not exist', async () => {
      const prismaError = new Prisma.PrismaClientKnownRequestError(
        'Record not found',
        {
          code: 'P2025',
          clientVersion: 'test',
        },
      );

      mockPrismaService.user.update.mockRejectedValue(prismaError);

      await expect(
        service.update('missing_user', { username: 'newname' }),
      ).rejects.toThrow(NotFoundException);
    });

    it('rethrows unexpected database errors', async () => {
      const error = new Error('Database unavailable');
      mockPrismaService.user.update.mockRejectedValue(error);

      await expect(
        service.update('user_123', { username: 'newname' }),
      ).rejects.toThrow(error);
    });
  });

  describe('deleteAccount with Sign in with Apple (#256 ACCT-6)', () => {
    beforeEach(() => {
      mockPrismaService.user.findUnique.mockResolvedValue(mockUser);
      mockPrismaService.user.deleteMany.mockResolvedValue({ count: 1 });
      mockRevokeApple.mockClear();
      mockRevokeApple.mockResolvedValue('revoked');
    });

    it('revokes with the linked Apple account ids before deleting Clerk', async () => {
      mockGetClerkUser.mockResolvedValue({
        externalAccounts: [
          { provider: 'oauth_apple', providerUserId: 'apple-sub' },
          { provider: 'oauth_google', providerUserId: 'google-sub' },
        ],
      });

      await service.deleteAccount('user_123', {
        appleAuthorizationCode: 'code-1',
      });

      expect(mockRevokeApple).toHaveBeenCalledWith(
        expect.objectContaining({
          authorizationCode: 'code-1',
          appleUserIds: ['apple-sub'],
        }),
      );
      expect(mockRevokeApple.mock.invocationCallOrder[0]).toBeLessThan(
        mockDeleteClerkUser.mock.invocationCallOrder.at(-1)!,
      );
      expect(mockDeleteClerkUser).toHaveBeenCalledWith('user_123');
    });

    it('still deletes the account when revoking fails', async () => {
      mockGetClerkUser.mockRejectedValue(new Error('Clerk is down'));

      await service.deleteAccount('user_123', {
        appleAuthorizationCode: 'code-1',
      });

      expect(mockRevokeApple).not.toHaveBeenCalled();
      expect(mockDeleteClerkUser).toHaveBeenCalledWith('user_123');
    });

    it('skips Apple entirely without a code', async () => {
      await service.deleteAccount('user_123');

      expect(mockRevokeApple).not.toHaveBeenCalled();
    });
  });

  describe('deleteAccount', () => {
    it('deletes the Clerk user and the local user record', async () => {
      mockPrismaService.user.findUnique.mockResolvedValue(mockUser);
      mockDeleteClerkUser.mockResolvedValue(undefined);
      mockPrismaService.user.deleteMany.mockResolvedValue({ count: 1 });

      await service.deleteAccount('user_123');

      expect(mockPrismaService.user.findUnique).toHaveBeenCalledWith({
        where: { id: 'user_123' },
      });
      expect(mockDeleteClerkUser).toHaveBeenCalledWith('user_123');
      expect(mockPrismaService.user.deleteMany).toHaveBeenCalledWith({
        where: { id: 'user_123' },
      });
    });

    // Their attached pins go with their posts and stories (a trigger, covered
    // in test/custom-locations.e2e-spec.ts)
    it('deletes the pins they dropped but never used, before the user row', async () => {
      mockPrismaService.user.findUnique.mockResolvedValue(mockUser);
      const order: string[] = [];
      mockPrismaService.location.deleteMany.mockImplementation(() => {
        order.push('pins');
        return Promise.resolve({ count: 1 });
      });
      mockPrismaService.user.deleteMany.mockImplementation(() => {
        order.push('user');
        return Promise.resolve({ count: 1 });
      });

      await service.deleteAccount('user_123');

      expect(mockPrismaService.location.deleteMany).toHaveBeenCalledWith({
        where: {
          createdBy: 'user_123',
          provider: 'custom',
          posts: { none: {} },
          stories: { none: {} },
        },
      });
      expect(order).toEqual(['pins', 'user']);
    });

    it('recomputes the places their posts rated, then deletes from Clerk, in one transaction', async () => {
      mockPrismaService.user.findUnique.mockResolvedValue(mockUser);
      mockPrismaService.post.groupBy.mockResolvedValue([
        { locationId: 'loc_b' },
        { locationId: 'loc_a' },
      ]);
      const order: string[] = [];
      mockPrismaService.$queryRaw.mockImplementation(
        (strings: TemplateStringsArray) => {
          order.push(
            strings.join('?').includes('trips') ? 'lock trips' : 'lock places',
          );
          return Promise.resolve([]);
        },
      );
      mockPrismaService.user.deleteMany.mockImplementation(() => {
        order.push('delete');
        return Promise.resolve({ count: 1 });
      });
      mockPrismaService.$executeRaw.mockImplementation(() => {
        order.push('refresh');
        return Promise.resolve(2);
      });
      mockDeleteClerkUser.mockImplementation(() => {
        order.push('clerk');
        return Promise.resolve();
      });

      await service.deleteAccount('user_123');

      expect(mockPrismaService.post.groupBy).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            trip: { ownerId: 'user_123' },
          }) as unknown,
        }),
      );
      expect(order).toEqual([
        'lock trips',
        'delete',
        'lock places',
        'refresh',
        'clerk',
      ]);
      expect(mockPrismaService.$executeRaw.mock.calls[0]).toContainEqual([
        'loc_a',
        'loc_b',
      ]);
      // A longer timeout than Prisma's 5s default
      expect(mockPrismaService.$transaction).toHaveBeenCalledWith(
        expect.any(Function),
        { timeout: 30_000 },
      );
    });

    it('locks their trips in id order', async () => {
      mockPrismaService.user.findUnique.mockResolvedValue(mockUser);

      await service.deleteAccount('user_123');

      const [strings, ownerId] = mockPrismaService.$queryRaw.mock.calls[0] as [
        TemplateStringsArray,
        string,
      ];
      expect(strings.join('?')).toMatch(
        /FROM trips WHERE owner_id = \? ORDER BY id FOR UPDATE/,
      );
      expect(ownerId).toBe('user_123');
    });

    it('throws NotFoundException when the user does not exist', async () => {
      mockPrismaService.user.findUnique.mockResolvedValue(null);

      await expect(service.deleteAccount('missing_user')).rejects.toThrow(
        NotFoundException,
      );

      expect(mockDeleteClerkUser).not.toHaveBeenCalled();
      expect(mockPrismaService.user.deleteMany).not.toHaveBeenCalled();
    });

    it('fails the transaction, rolling back the local delete, if Clerk deletion fails', async () => {
      mockPrismaService.user.findUnique.mockResolvedValue(mockUser);
      mockDeleteClerkUser.mockRejectedValueOnce(
        new Error('Clerk deletion failed'),
      );

      // The error escaping the transaction callback is what makes Prisma roll
      // back; test/ratings.e2e-spec.ts checks the rollback against Postgres
      await expect(service.deleteAccount('user_123')).rejects.toThrow(
        'Clerk deletion failed',
      );
      expect(mockDeleteClerkUser).toHaveBeenCalledWith('user_123');
    });

    it('never deletes from Clerk if the local delete fails', async () => {
      mockPrismaService.user.findUnique.mockResolvedValue(mockUser);
      mockPrismaService.user.deleteMany.mockRejectedValueOnce(
        new Error('Transaction timed out'),
      );

      await expect(service.deleteAccount('user_123')).rejects.toThrow(
        'Transaction timed out',
      );
      expect(mockDeleteClerkUser).not.toHaveBeenCalled();
    });

    it("deletes everything under the user's prefix after Clerk and the database", async () => {
      mockPrismaService.user.findUnique.mockResolvedValue(mockUser);
      const order: string[] = [];
      mockPrismaService.pendingMediaDeletion.upsert.mockImplementation(() => {
        order.push('record');
        return Promise.resolve({});
      });
      mockDeleteClerkUser.mockImplementation(() => {
        order.push('clerk');
        return Promise.resolve();
      });
      mockStorageService.listKeys.mockResolvedValue([
        'users/user_123/posts/a.jpg',
        'users/user_123/stories/b.jpg',
        'users/user_123/avatars/c.jpg',
      ]);
      mockStorageService.deleteObjectsStrict.mockImplementation(() => {
        order.push('s3');
        return Promise.resolve();
      });
      mockPrismaService.pendingMediaDeletion.deleteMany.mockImplementation(
        () => {
          order.push('done');
          return Promise.resolve({ count: 1 });
        },
      );

      await service.deleteAccount('user_123');

      // The prefix is recorded inside the transaction, with the rows
      expect(
        mockPrismaService.pendingMediaDeletion.upsert,
      ).toHaveBeenCalledWith({
        where: { prefix: 'users/user_123/' },
        create: { prefix: 'users/user_123/' },
        update: {},
      });
      expect(mockStorageService.listKeys).toHaveBeenCalledWith(
        'users/user_123/',
      );
      expect(mockStorageService.deleteObjectsStrict).toHaveBeenCalledWith([
        'users/user_123/posts/a.jpg',
        'users/user_123/stories/b.jpg',
        'users/user_123/avatars/c.jpg',
      ]);
      expect(
        mockPrismaService.pendingMediaDeletion.deleteMany,
      ).toHaveBeenCalledWith({ where: { prefix: 'users/user_123/' } });
      expect(order).toEqual(['record', 'clerk', 's3', 'done']);
    });

    it.each([
      [
        'Clerk fails',
        () => mockDeleteClerkUser.mockRejectedValueOnce(new Error('boom')),
      ],
      [
        'the transaction times out',
        () =>
          mockPrismaService.user.deleteMany.mockRejectedValueOnce(
            new Error('boom'),
          ),
      ],
    ])('leaves every photo if %s (#185)', async (_case, fail) => {
      mockPrismaService.user.findUnique.mockResolvedValue(mockUser);
      fail();

      await expect(service.deleteAccount('user_123')).rejects.toThrow('boom');

      expect(mockStorageService.listKeys).not.toHaveBeenCalled();
      expect(mockStorageService.deleteObjectsStrict).not.toHaveBeenCalled();
    });

    it('retries S3, then leaves the prefix for the cleanup job, without failing the delete', async () => {
      jest.useFakeTimers();
      jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
      try {
        mockPrismaService.user.findUnique.mockResolvedValue(mockUser);
        mockStorageService.listKeys.mockResolvedValue([
          'users/user_123/posts/a.jpg',
        ]);
        mockStorageService.deleteObjectsStrict.mockRejectedValue(
          new Error('S3 unavailable'),
        );

        const deleting = service.deleteAccount('user_123');
        await jest.runAllTimersAsync();
        await expect(deleting).resolves.toBeUndefined();

        expect(mockDeleteClerkUser).toHaveBeenCalledWith('user_123');
        expect(mockStorageService.deleteObjectsStrict).toHaveBeenCalledTimes(3);
        expect(
          mockPrismaService.pendingMediaDeletion.deleteMany,
        ).not.toHaveBeenCalled();
      } finally {
        jest.useRealTimers();
      }
    });

    it('finishes on a retry when S3 fails once', async () => {
      jest.useFakeTimers();
      try {
        mockPrismaService.user.findUnique.mockResolvedValue(mockUser);
        mockStorageService.deleteObjectsStrict.mockRejectedValueOnce(
          new Error('S3 unavailable'),
        );

        const deleting = service.deleteAccount('user_123');
        await jest.runAllTimersAsync();
        await deleting;

        expect(mockStorageService.deleteObjectsStrict).toHaveBeenCalledTimes(2);
        expect(
          mockPrismaService.pendingMediaDeletion.deleteMany,
        ).toHaveBeenCalledTimes(1);
      } finally {
        jest.useRealTimers();
      }
    });
  });

  describe('listUsers', () => {
    it('returns paginated users without cursor', async () => {
      const mockUsers = [
        mockUser,
        { ...mockUser, id: 'user_456', username: 'testuser2' },
      ];

      mockPrismaService.user.findMany.mockResolvedValue(mockUsers);

      const result = await service.listUsers('viewer_1', { limit: 20 });

      expect(result.items).toEqual(mockUsers);
      expect(result.nextCursor).toBeNull();
      expect(mockPrismaService.user.findMany).toHaveBeenCalledWith({
        where: { username: { not: null }, ...notBlockedWith('viewer_1') },
        take: 21,
        orderBy: [{ id: 'asc' }],
      });
    });

    it('returns paginated users with cursor', async () => {
      const mockUsers = [
        { ...mockUser, id: 'user_456', username: 'testuser2' },
      ];

      mockPrismaService.user.findMany.mockResolvedValue(mockUsers);

      const result = await service.listUsers('viewer_1', {
        cursor: encodeCursor('users', ['user_123']),
        limit: 20,
      });

      expect(result.items).toEqual(mockUsers);
      expect(result.nextCursor).toBeNull();
      expect(mockPrismaService.user.findMany).toHaveBeenCalledWith({
        where: {
          OR: [{ id: { gt: 'user_123' } }],
          username: { not: null },
          ...notBlockedWith('viewer_1'),
        },
        take: 21,
        orderBy: [{ id: 'asc' }],
      });
    });

    it('returns nextCursor when there are more results', async () => {
      const mockUsers = Array.from({ length: 21 }, (_, i) => ({
        ...mockUser,
        id: `user_${i}`,
      }));

      mockPrismaService.user.findMany.mockResolvedValue(mockUsers);

      const result = await service.listUsers('viewer_1', { limit: 20 });

      expect(result.items).toHaveLength(20);
      expect(decodeCursor(result.nextCursor!, 'users', ['string'])).toEqual([
        'user_19',
      ]);
    });

    it('returns empty list when no users exist', async () => {
      mockPrismaService.user.findMany.mockResolvedValue([]);

      const result = await service.listUsers('viewer_1', { limit: 20 });

      expect(result.items).toEqual([]);
      expect(result.nextCursor).toBeNull();
    });
  });
});

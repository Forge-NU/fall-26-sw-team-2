import { Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { StoriesCleanupService } from './stories-cleanup.service';

const rows = (...keys: string[]) => keys.map((s3_key) => ({ s3_key }));

describe('StoriesCleanupService', () => {
  let service: StoriesCleanupService;

  const raw = { $queryRaw: jest.fn(), $executeRaw: jest.fn() };
  // The pin sweep runs each batch in a transaction; the raw mocks are its tx
  const pendingMediaDeletion = { findMany: jest.fn(), deleteMany: jest.fn() };
  const prisma = {
    ...raw,
    pendingMediaDeletion,
    $transaction: jest.fn((fn: (tx: typeof raw) => unknown) => fn(raw)),
  };
  const storage = {
    deleteObjects: jest.fn(),
    deleteObjectsStrict: jest.fn(),
    listKeys: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);

    const module = await Test.createTestingModule({
      providers: [
        StoriesCleanupService,
        { provide: PrismaService, useValue: prisma },
        { provide: StorageService, useValue: storage },
      ],
    }).compile();

    service = module.get(StoriesCleanupService);
  });

  afterEach(() => jest.restoreAllMocks());

  it('deletes expired stories that were not kept, then their S3 objects', async () => {
    prisma.$queryRaw.mockResolvedValueOnce(rows('a.jpg', 'b.jpg'));

    await expect(service.deleteExpired()).resolves.toBe(2);

    const [[strings]] = prisma.$queryRaw.mock.calls as [[string[]]];
    const sql = strings.join('?');
    expect(sql).toContain('NOT keep_on_trip AND expires_at <= now()');
    expect(sql).toContain('FOR UPDATE SKIP LOCKED');
    expect(storage.deleteObjects).toHaveBeenCalledWith(['a.jpg', 'b.jpg']);
  });

  it('keeps going in batches until a batch comes back short', async () => {
    prisma.$queryRaw
      .mockResolvedValueOnce(rows('a', 'b'))
      .mockResolvedValueOnce(rows('c', 'd'))
      .mockResolvedValueOnce(rows('e'));

    await expect(service.deleteExpired(2)).resolves.toBe(5);

    expect(prisma.$queryRaw).toHaveBeenCalledTimes(3);
    expect(storage.deleteObjects).toHaveBeenNthCalledWith(1, ['a', 'b']);
    expect(storage.deleteObjects).toHaveBeenNthCalledWith(2, ['c', 'd']);
    expect(storage.deleteObjects).toHaveBeenNthCalledWith(3, ['e']);
  });

  it('stops after an empty batch', async () => {
    prisma.$queryRaw
      .mockResolvedValueOnce(rows('a', 'b'))
      .mockResolvedValueOnce([]);

    await expect(service.deleteExpired(2)).resolves.toBe(2);
    expect(storage.deleteObjects).toHaveBeenCalledTimes(1);
  });

  it('does nothing when no stories have expired', async () => {
    prisma.$queryRaw.mockResolvedValueOnce([]);

    await expect(service.deleteExpired()).resolves.toBe(0);
    expect(storage.deleteObjects).not.toHaveBeenCalled();
  });

  it('defaults to batches of 1,000, the S3 DeleteObjects limit', async () => {
    prisma.$queryRaw.mockResolvedValueOnce([]);

    await service.deleteExpired();

    expect(prisma.$queryRaw.mock.calls[0]).toContain(1000);
  });

  describe('deleteUnusedPins', () => {
    const ids = (...list: string[]) => list.map((id) => ({ id }));

    it('locks pins over 24 hours old that no post or story uses, then deletes them', async () => {
      prisma.$queryRaw.mockResolvedValueOnce(ids('a', 'b', 'c'));
      prisma.$executeRaw.mockResolvedValueOnce(3);

      await expect(service.deleteUnusedPins()).resolves.toBe(3);

      const [[select, ...selectValues]] = prisma.$queryRaw.mock.calls as [
        [string[], ...unknown[]],
      ];
      const selectSql = select.join('?');
      expect(selectSql).toContain("l.provider = 'custom'");
      expect(selectSql).toContain('make_interval(hours => ?)');
      expect(selectSql).toContain('NOT EXISTS (SELECT 1 FROM posts');
      expect(selectSql).toContain('NOT EXISTS (SELECT 1 FROM stories');
      expect(selectSql).toContain('FOR UPDATE SKIP LOCKED');
      expect(selectValues).toEqual([24, 1000]);

      const [[remove, ...removeValues]] = prisma.$executeRaw.mock.calls as [
        [string[], ...unknown[]],
      ];
      const removeSql = remove.join('?');
      // Checked again in a new statement, so a pin attached just before the
      // lock is kept rather than failing the delete
      expect(removeSql).toContain('NOT EXISTS (SELECT 1 FROM posts');
      expect(removeSql).toContain('NOT EXISTS (SELECT 1 FROM stories');
      expect(removeValues).toEqual([['a', 'b', 'c']]);
      // Pins have no S3 objects
      expect(storage.deleteObjects).not.toHaveBeenCalled();
    });

    it('keeps going in batches until a batch finds fewer pins than its size', async () => {
      prisma.$queryRaw
        .mockResolvedValueOnce(ids('a', 'b'))
        .mockResolvedValueOnce(ids('c', 'd'))
        .mockResolvedValueOnce(ids('e'));
      prisma.$executeRaw
        .mockResolvedValueOnce(2)
        .mockResolvedValueOnce(1) // one was attached in between and kept
        .mockResolvedValueOnce(1);

      await expect(service.deleteUnusedPins(2)).resolves.toBe(4);
      expect(prisma.$queryRaw).toHaveBeenCalledTimes(3);
    });

    it('stops without deleting when nothing is old and unused', async () => {
      prisma.$queryRaw.mockResolvedValueOnce([]);

      await expect(service.deleteUnusedPins()).resolves.toBe(0);
      expect(prisma.$executeRaw).not.toHaveBeenCalled();
    });
  });

  describe('deletePendingMedia (#185)', () => {
    const pending = (...prefixes: string[]) =>
      prefixes.map((prefix) => ({ prefix, createdAt: new Date() }));

    it('deletes what account deletion left under each prefix, then its row', async () => {
      pendingMediaDeletion.findMany.mockResolvedValue(
        pending('users/a/', 'users/b/'),
      );
      storage.listKeys.mockImplementation((prefix: string) =>
        Promise.resolve([`${prefix}posts/1.jpg`]),
      );

      await expect(service.deletePendingMedia()).resolves.toBe(2);

      expect(storage.deleteObjectsStrict).toHaveBeenCalledWith([
        'users/a/posts/1.jpg',
      ]);
      expect(storage.deleteObjectsStrict).toHaveBeenCalledWith([
        'users/b/posts/1.jpg',
      ]);
      expect(pendingMediaDeletion.deleteMany).toHaveBeenCalledWith({
        where: { prefix: 'users/a/' },
      });
      expect(pendingMediaDeletion.deleteMany).toHaveBeenCalledWith({
        where: { prefix: 'users/b/' },
      });
    });

    it('keeps a prefix that fails again for the next run, and goes on to the rest', async () => {
      jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
      pendingMediaDeletion.findMany.mockResolvedValue(
        pending('users/a/', 'users/b/'),
      );
      storage.listKeys.mockResolvedValue(['k']);
      storage.deleteObjectsStrict
        .mockRejectedValueOnce(new Error('S3 unavailable'))
        .mockResolvedValueOnce(undefined);

      await expect(service.deletePendingMedia()).resolves.toBe(1);

      expect(pendingMediaDeletion.deleteMany).toHaveBeenCalledTimes(1);
      expect(pendingMediaDeletion.deleteMany).toHaveBeenCalledWith({
        where: { prefix: 'users/b/' },
      });
    });
  });
});

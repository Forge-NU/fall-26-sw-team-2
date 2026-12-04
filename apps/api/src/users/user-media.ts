import { Logger } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';

const logger = new Logger('UserMedia');

// Every upload is stored under users/{id}/ (the media service picks the key,
// and posts and stories reject keys outside it), so the prefix finds all of a
// user's objects, including avatars and uploads that never made it into a post
// or story.
export const userMediaPrefix = (userId: string) => `users/${userId}/`;

// Called in the transaction that deletes the user's rows, so the record of
// what's left to delete in S3 commits or rolls back with them (#185)
export async function recordUserMediaDeletion(
  tx: Prisma.TransactionClient,
  userId: string,
): Promise<void> {
  const prefix = userMediaPrefix(userId);
  await tx.pendingMediaDeletion.upsert({
    where: { prefix },
    create: { prefix },
    update: {},
  });
}

// Deletes every object under the prefix, then its pending row. Throws if S3
// fails, leaving the row. Deleting is idempotent, so it's safe to run again.
export async function deleteMediaPrefix(
  prisma: PrismaService,
  storage: StorageService,
  prefix: string,
): Promise<void> {
  await storage.deleteObjectsStrict(await storage.listKeys(prefix));
  await prisma.pendingMediaDeletion.deleteMany({ where: { prefix } });
}

// Waits between attempts after the first one fails
export const PURGE_RETRY_DELAYS_MS = [500, 2_000];

// Runs after the account's rows are deleted. Retries a few times; if S3 still
// fails, the pending row stays for the cleanup job. Never throws: the account
// is already gone, so the delete itself succeeded.
export async function purgeUserMedia(
  prisma: PrismaService,
  storage: StorageService,
  userId: string,
  retryDelaysMs = PURGE_RETRY_DELAYS_MS,
): Promise<void> {
  const prefix = userMediaPrefix(userId);
  for (let attempt = 0; ; attempt++) {
    try {
      await deleteMediaPrefix(prisma, storage, prefix);
      return;
    } catch (e) {
      if (attempt >= retryDelaysMs.length) {
        logger.error(
          `Failed to delete ${prefix}; the cleanup job will retry`,
          e instanceof Error ? e.stack : String(e),
        );
        return;
      }
      await new Promise((resolve) =>
        setTimeout(resolve, retryDelaysMs[attempt]),
      );
    }
  }
}

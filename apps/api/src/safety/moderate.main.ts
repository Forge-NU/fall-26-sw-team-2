import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { CommentsService } from '../comments/comments.service';
import { PostsService } from '../posts/posts.service';
import { PrismaService } from '../prisma/prisma.service';
import { StoriesService } from '../stories/stories.service';
import { UsersService } from '../users/users.service';

// Moderation for reports (#176 SAFE-1, docs/process/moderation.md). In AWS,
// run it from a shell in the API task (ECS Exec):
//   node dist/src/safety/moderate.main.js <command> [id]
// Locally: npm run moderate:dev -- <command> [id]
//
// Commands:
//   reports              open reports, oldest first
//   remove-post <id>     deletes a post (and its photos and comments)
//   remove-comment <id>  deletes a comment and its replies
//   remove-story <id>    deletes a story
//   remove-user <id>     deletes the account, everything in it, and the Clerk user
//   resolve <reportId>   marks a report handled
//
// Removing something also resolves every open report about it.
const USAGE =
  'Usage: moderate <reports | remove-post | remove-comment | remove-story | remove-user | resolve> [id]';

async function run() {
  const [command, id] = process.argv.slice(2);
  if (!command || (command !== 'reports' && !id)) {
    console.error(USAGE);
    process.exitCode = 1;
    return;
  }

  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });
  try {
    const prisma = app.get(PrismaService);
    const resolveFor = (targetType: 'post' | 'comment' | 'story' | 'user') =>
      prisma.report.updateMany({
        where: { targetType, targetId: id, resolvedAt: null },
        data: { resolvedAt: new Date() },
      });

    switch (command) {
      case 'reports': {
        const reports = await prisma.report.findMany({
          where: { resolvedAt: null },
          orderBy: { createdAt: 'asc' },
          take: 200,
        });
        console.table(
          reports.map((r) => ({
            id: r.id,
            created: r.createdAt.toISOString(),
            type: r.targetType,
            target: r.targetId,
            reason: r.reason,
            reporter: r.reporterId,
            details: r.details ?? '',
          })),
        );
        break;
      }
      case 'remove-post': {
        const post = await prisma.post.findUniqueOrThrow({
          where: { id },
          select: { trip: { select: { ownerId: true } } },
        });
        await app.get(PostsService).remove(post.trip.ownerId, id);
        await resolveFor('post');
        break;
      }
      case 'remove-comment': {
        const comment = await prisma.comment.findUniqueOrThrow({
          where: { id },
          select: { authorId: true },
        });
        await app.get(CommentsService).remove(comment.authorId, id);
        await resolveFor('comment');
        break;
      }
      case 'remove-story': {
        const story = await prisma.story.findUniqueOrThrow({
          where: { id },
          select: { ownerId: true },
        });
        await app.get(StoriesService).remove(story.ownerId, id);
        await resolveFor('story');
        break;
      }
      case 'remove-user': {
        await app.get(UsersService).deleteAccount(id);
        await resolveFor('user');
        break;
      }
      case 'resolve': {
        await prisma.report.update({
          where: { id },
          data: { resolvedAt: new Date() },
        });
        break;
      }
      default:
        console.error(USAGE);
        process.exitCode = 1;
        return;
    }
    if (command !== 'reports') console.log(`Done: ${command} ${id}`);
  } finally {
    await app.close();
  }
}

run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});

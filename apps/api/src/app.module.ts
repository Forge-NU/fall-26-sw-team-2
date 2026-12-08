import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { UsersModule } from './users/users.module';
import { LocationsModule } from './locations/locations.module';
import { FollowsModule } from './follows/follows.module';
import { TripsModule } from './trips/trips.module';
import { PostsModule } from './posts/posts.module';
import { StoriesModule } from './stories/stories.module';
import { MediaModule } from './media/media.module';
import { LikesModule } from './likes/likes.module';
import { SavesModule } from './saves/saves.module';
import { CommentsModule } from './comments/comments.module';
import { WebhooksModule } from './webhooks/webhooks.module';
import { SearchModule } from './search/search.module';
import { NotificationsModule } from './notifications/notifications.module';
import { InvitesModule } from './invites/invites.module';
import { FeedModule } from './feed/feed.module';
import { MapModule } from './map/map.module';
import { PlacesModule } from './places/places.module';
import { BucketModule } from './bucket/bucket.module';
import { SafetyModule } from './safety/safety.module';
import { RateLimitModule } from './common/throttling/rate-limit.module';

@Module({
  imports: [
    RateLimitModule,
    UsersModule,
    FollowsModule,
    TripsModule,
    PostsModule,
    LocationsModule,
    StoriesModule,
    MediaModule,
    LikesModule,
    SavesModule,
    CommentsModule,
    WebhooksModule,
    SearchModule,
    NotificationsModule,
    InvitesModule,
    FeedModule,
    MapModule,
    PlacesModule,
    BucketModule,
    SafetyModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}

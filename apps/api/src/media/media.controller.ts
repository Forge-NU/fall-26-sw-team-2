import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { ClerkAuthGuard } from '../auth/clerk-auth.guard';
import { UserThrottlerGuard } from '../common/throttling/user-throttler.guard';
import { PerMinute, UPLOADS_PER_MINUTE } from '../common/throttling/throttle';
import { CurrentUser } from '../auth/current-user.decorator';
import { CreateUploadDto } from './dto/create-upload.dto';
import { MediaService } from './media.service';

@Controller('media')
@UseGuards(ClerkAuthGuard, UserThrottlerGuard)
export class MediaController {
  constructor(private readonly mediaService: MediaService) {}

  @PerMinute(UPLOADS_PER_MINUTE)
  @Post('uploads')
  createUpload(@CurrentUser() userId: string, @Body() dto: CreateUploadDto) {
    return this.mediaService.createUpload(userId, dto);
  }
}

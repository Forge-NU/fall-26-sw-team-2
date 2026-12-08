import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ClerkAuthGuard } from '../auth/clerk-auth.guard';
import { UserThrottlerGuard } from '../common/throttling/user-throttler.guard';
import { PerMinute, SEARCH_PER_MINUTE } from '../common/throttling/throttle';
import { CurrentUser } from '../auth/current-user.decorator';
import { SearchQueryDto } from './dto/search-query.dto';
import { SearchService } from './search.service';

@Controller('search')
@UseGuards(ClerkAuthGuard, UserThrottlerGuard)
@PerMinute(SEARCH_PER_MINUTE)
export class SearchController {
  constructor(private readonly searchService: SearchService) {}
  @Get()
  search(@CurrentUser() viewerId: string, @Query() query: SearchQueryDto) {
    return this.searchService.search(viewerId, query);
  }
}

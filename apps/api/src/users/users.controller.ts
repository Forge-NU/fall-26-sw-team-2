import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { UsersService } from './users.service';
import { ClerkAuthGuard } from '../auth/clerk-auth.guard';
import { UserThrottlerGuard } from '../common/throttling/user-throttler.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import { UpdateMeDto } from './dto/update-me.dto';
import { DeleteMeDto } from './dto/delete-me.dto';
import { CreateProfileDto } from './dto/create-profile.dto';
import { FollowsService } from '../follows/follows.service';
import type {
  PaginatedResponse,
  UserResponse,
  UserSummary,
  UsernameAvailabilityResponse,
} from 'shared-types';
import { PaginationQueryDto } from '../common/pagination';
import { mapUserToResponse } from './utils/user.mapper';
import { UsernameAvailabilityDto } from './dto/username-availability.dto';
import { StorageService } from '../storage/storage.service';

@Controller()
export class UsersController {
  constructor(
    private readonly usersService: UsersService,
    private readonly followsService: FollowsService,
    private readonly storage: StorageService,
  ) {}

  @Get('me')
  @UseGuards(ClerkAuthGuard, UserThrottlerGuard)
  async getMe(@CurrentUser() userId: string): Promise<UserResponse> {
    const user = await this.usersService.findById(userId);

    if (!user) {
      throw new NotFoundException('User not found');
    }

    return {
      ...(await this.followsService.getCounts(user.id)),
      ...(await mapUserToResponse(this.storage, user)),
    };
  }

  @Post('me/profile')
  @UseGuards(ClerkAuthGuard, UserThrottlerGuard)
  async createProfile(
    @CurrentUser() userId: string,
    @Body() dto: CreateProfileDto,
  ): Promise<UserResponse> {
    const user = await this.usersService.createProfile(userId, dto);

    return {
      ...(await this.followsService.getCounts(user.id)),
      ...(await mapUserToResponse(this.storage, user)),
    };
  }

  @Patch('me')
  @UseGuards(ClerkAuthGuard, UserThrottlerGuard)
  async updateMe(
    @CurrentUser() userId: string,
    @Body() dto: UpdateMeDto,
  ): Promise<UserResponse> {
    const user = await this.usersService.update(userId, dto);

    return {
      ...(await this.followsService.getCounts(user.id)),
      ...(await mapUserToResponse(this.storage, user)),
    };
  }

  @Delete('me')
  @HttpCode(204)
  @UseGuards(ClerkAuthGuard, UserThrottlerGuard)
  async deleteMe(
    @CurrentUser() userId: string,
    // A DELETE usually has no body
    @Body() dto: DeleteMeDto | undefined,
  ): Promise<void> {
    await this.usersService.deleteAccount(userId, {
      appleAuthorizationCode: dto?.appleAuthorizationCode,
    });
  }

  @Get('users/username-availability')
  @UseGuards(ClerkAuthGuard, UserThrottlerGuard)
  async checkUsername(
    @Query() query: UsernameAvailabilityDto,
  ): Promise<UsernameAvailabilityResponse> {
    return {
      available: await this.usersService.isUsernameAvailable(query.username),
    };
  }

  @Get('users/id/:id')
  @UseGuards(ClerkAuthGuard, UserThrottlerGuard)
  async findById(
    @CurrentUser() viewerId: string,
    @Param('id') id: string,
  ): Promise<UserResponse> {
    const user = await this.usersService.findById(id);

    // A block either way hides the profile (#176 SAFE-1)
    if (!user || (await this.usersService.isBlockedWith(viewerId, user.id))) {
      throw new NotFoundException('User not found');
    }

    return {
      ...(await this.followsService.getCounts(user.id)),
      ...(await mapUserToResponse(this.storage, user)),
    };
  }

  @Get('users/:username')
  @UseGuards(ClerkAuthGuard, UserThrottlerGuard)
  async findByUsername(
    @CurrentUser() viewerId: string,
    @Param('username') username: string,
  ): Promise<UserResponse> {
    const user = await this.usersService.findByUsername(username);
    if (!user || (await this.usersService.isBlockedWith(viewerId, user.id))) {
      throw new NotFoundException('User not found');
    }
    return {
      ...(await this.followsService.getCounts(user.id)),
      ...(await mapUserToResponse(this.storage, user)),
    };
  }

  @Get('users')
  @UseGuards(ClerkAuthGuard, UserThrottlerGuard)
  async listUsers(
    @CurrentUser() viewerId: string,
    @Query() query: PaginationQueryDto,
  ): Promise<PaginatedResponse<UserSummary>> {
    const result = await this.usersService.listUsers(viewerId, query);

    return {
      items: await Promise.all(
        result.items.map((user) => mapUserToResponse(this.storage, user)),
      ),
      nextCursor: result.nextCursor,
    };
  }
}

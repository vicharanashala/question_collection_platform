import {
  Controller,
  Get,
  Patch,
  Post,
  Query,
  Body,
  UseGuards,
  HttpCode,
  HttpStatus,
  Req,
  Param,
} from '@nestjs/common';
import { UserService } from './user.service';
import { UpdateProfileDto, UpdateCropDetailsDto } from './dto';
import { JwtAuthGuard } from '../../shared/middleware/guards/jwt-auth.guard';
import { Request } from 'express';
import { CacheInvalidate } from '../../shared/database/cache/decorators/cache-invalidate.decorator';
import { Cacheable } from '../../shared/database/cache/decorators/cacheable.decorator';
import { Throttle } from '@nestjs/throttler';
import { RateLimit } from '../../shared/database/cache/decorators/rate-limit.decorator';
import { ApiKeyAuth } from '../../shared/middleware/decorators/api-key-auth.decorator';
import { Types } from 'mongoose';

interface AuthenticatedRequest extends Request {
  user: { id: string; mobileNumber: string; role: string };
}

@Controller('users')
@UseGuards(JwtAuthGuard)
export class UserController {
  constructor(private readonly userService: UserService) {}

  /**
   * GET /users/me
   * Returns the authenticated user's full profile including crops.
   */
  @Get('me')
  @HttpCode(HttpStatus.OK)
  @Cacheable('user', 180)
  async getProfile(@Req() req: AuthenticatedRequest) {
    const userObjectId = new Types.ObjectId(req.user.id);
    const user = await this.userService.getProfile(userObjectId);
    const userStringId = user._id.toString();
    return {
      id: userStringId,
      mobileNumber: user.mobileNumber,
      name: user.name,
      username: user.username,
      category: user.category,
      state: user.state,
      district: user.district,
      block: user.block,
      village: user.village,
      languagePreference: user.languagePreference,
      verificationStatus: user.verificationStatus,
      rejectionReason: user.rejectionReason ?? null,
      rejectedAt: user.rejectedAt ?? null,
      role: user.role,
      age:              user.age,
      gender:           user.gender,
      farmSize:         user.farmSize,
      season:           user.season,
      cropType:         user.cropType,
      courseName:       user.courseName,
      collegeName:      user.collegeName,
      universityName:   user.universityName,
      organisationType: user.organisationType,
      organizationName: user.organizationName,
      organizationRole: user.organizationRole,
      consentGiven: user.consentGiven,
      consentTimestamp: user.consentTimestamp,
      createdAt: user.createdAt,
      lastLoginAt: user.lastLoginAt,
      crops: user.crops,
    };
  }

  /**
   * GET /users/:mobileNumber/anveshan/check-completion
   * Returns whether the given user (identified by mobile number) has completed all Anveshan
   * requirements (25 questions + 1 crop + 1 pest + 1 weed + 1 disease, then 2 answers to their own questions).
   * Authenticated via x-api-key header (no JWT required).
   */
  @Get(':mobileNumber/anveshan/check-completion')
  @ApiKeyAuth()
  @Throttle({ default: { limit: 300, ttl: 60_000 } })
  @RateLimit(120, 60, 'anveshan_check_completion')
  @HttpCode(HttpStatus.OK)
  async getAnveshanProgress(@Param('mobileNumber') mobileNumber: string) {
    return this.userService.getAnveshanProgress(mobileNumber);
  }

  /**
   * GET /users/me/leaderboard
   * Returns the top users ranked by total earnings, with the current user's position.
   */
  @Get('me/leaderboard')
  @HttpCode(HttpStatus.OK)
  @Cacheable('leaderboard', 300)
  async getLeaderboard(
    @Req() req: AuthenticatedRequest,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
  ) {
    return this.userService.getLeaderboard(req.user.id, {
      limit: limit ? parseInt(limit, 10) : undefined,
      offset: offset ? parseInt(offset, 10) : undefined,
    });
  }

  /**
   * PATCH /users/me
   * Update editable profile fields (name, location, language preference, crops).
   */
  @Patch('me')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @RateLimit(10, 60, 'user_update_profile')
  @HttpCode(HttpStatus.OK)
  @CacheInvalidate('user:*')
  async updateProfile(
    @Req() req: AuthenticatedRequest,
    @Body() dto: UpdateProfileDto,
  ) {
    const objectId = new Types.ObjectId(req.user.id)
    const user = await this.userService.updateProfile(objectId, dto);
    return { user };
  }

  /**
   * POST /users/me/anveshan/refresh
   * Re-fetches the user's Anveshan record and updates name, state and district if they changed.
   */
  @Post('me/anveshan/refresh')
  @Throttle({ default: { limit: 15, ttl: 60_000 } })
  @RateLimit(5, 60, 'user_anveshan_refresh')
  @HttpCode(HttpStatus.OK)
  @CacheInvalidate('user:*')
  async refreshFromAnveshan(@Req() req: AuthenticatedRequest) {
    const { user, updatedFields } = await this.userService.refreshFromAnveshan(req.user.id);
    return {
      updatedFields,
      user: { name: user.name, state: user.state, district: user.district },
    };
  }

  /**
   * GET /users/me/notifications
   * Paginated notification list with unread count.
   */
  @Get('me/notifications')
  @HttpCode(HttpStatus.OK)
  @Cacheable('notifications', 60)
  async getNotifications(
    @Req() req: AuthenticatedRequest,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.userService.getNotifications(req.user.id, {
      page: page ? parseInt(page, 10) : undefined,
      limit: limit ? parseInt(limit, 10) : undefined,
    });
  }

  /**
   * PATCH /users/me/notifications/read-all
   * Mark all unread notifications as read.
   */
  @Patch('me/notifications/read-all')
  @HttpCode(HttpStatus.OK)
  @CacheInvalidate('user:*')
  async markAllRead(@Req() req: AuthenticatedRequest) {
    await this.userService.markAllNotificationsRead(req.user.id);
    return { success: true };
  }

  /**
   * PATCH /users/me/notifications/:id/read
   * Mark a single notification as read.
   */
  @Patch('me/notifications/:id/read')
  @HttpCode(HttpStatus.OK)
  async markAsRead(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
  ) {
    await this.userService.markAsRead(req.user.id, id);
    return { success: true };
  }

  /**
   * PATCH /users/me/crops
   * Replace the user's crop list (full upsert). Crops can also be set via PATCH /users/me.
   */
  @Patch('me/crops')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @RateLimit(10, 60, 'user_update_crops')
  @HttpCode(HttpStatus.OK)
  @CacheInvalidate('user:*')
  async updateCropDetails(
    @Req() req: AuthenticatedRequest,
    @Body() dto: UpdateCropDetailsDto,
  ) {
    const objectId = new Types.ObjectId(req.user.id)
    const crops = await this.userService.updateCropDetails(objectId, dto);
    return { crops };
  }
}
import {
  Controller,
  Post,
  Get,
  Patch,
  Body,
  Query,
  UseGuards,
  HttpCode,
  HttpStatus,
  Req,
  UnauthorizedException,
  BadRequestException,
  BadGatewayException,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { AuthService, AuthResponse } from './auth.service';
import {
  RequestOtpDto,
  VerifyOtpDto,
  RegisterDto,
  UpdateMeDto,
  RequestEmailOtpDto,
  VerifyEmailOtpDto,
  EmailLoginFallbackDto,
  RefreshTokenDto,
} from './dto';
import { Public } from '../../shared/middleware/decorators/public.decorator';
import { SkipConsentCheck } from '../../shared/middleware/decorators/skip-consent-check.decorator';
import { JwtAuthGuard } from '../../shared/middleware/guards/jwt-auth.guard';
import { Request } from 'express';
import axios from "axios";
import { ReqMeta, RequestMeta } from '@/shared/middleware/decorators/request-meta.decorator';
import { RegistrationAuthGuard } from '@/shared/middleware/guards/registration-auth.guard';
import { RateLimit } from '../../shared/database/cache/decorators/rate-limit.decorator';

interface AuthenticatedRequest extends Request {
  user: { id: string; mobileNumber: string; role: string, sid:string };
}

// Same limit as the mobile OTP request: 10 calls per 15 minutes.
const EMAIL_OTP_THROTTLE = { default: { limit: 10, ttl: 900_000 } };

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  /**
   * POST /auth/request-otp
   * Rate-limited: 3 OTP requests per 15-minute window per mobile number.
   */
  @Public()
  @Post('request-otp')
  @Throttle({ default: { limit: 10, ttl: 900_000 } }) // 10 per 15 min
  @HttpCode(HttpStatus.OK)
  async requestOtp(@Body() dto: RequestOtpDto) {
    return this.authService.requestOtp(dto);
  }

  /**
   * POST /auth/verify-otp
   * Returns auth tokens for registered users, or a temp token for new users
   * who still need to complete registration.
   */
  @Public()
  @Post('verify-otp')
  @Throttle(EMAIL_OTP_THROTTLE)
  @HttpCode(HttpStatus.OK)
  async verifyOtp(@Body() dto: VerifyOtpDto, @ReqMeta() meta?:RequestMeta) {
    return this.authService.verifyOtp(dto.mobileNumber, dto, meta);
  }

  /**
   * POST /auth/register
   * Complete new-user registration. Requires a valid registration temp token
   * returned from verify-otp on first login.
   */
  // Public so the global JWT guard skips it; RegistrationAuthGuard checks the registration token.
  @Public()
  @UseGuards(RegistrationAuthGuard)
  @Post('register')
  @Throttle({ default: { limit: 10, ttl: 900_000 } })
  @HttpCode(HttpStatus.CREATED)
async register(
  @Body() dto: RegisterDto,
  @Req() req: { user: { id: string } },
  @ReqMeta() meta?: RequestMeta,
) {
  return this.authService.register(dto, req.user.id, meta);
}

  /**
   * POST /auth/register/request-email-otp
   * Sends a 6-digit verification OTP to the email address entered during registration.
   * Requires the registration temp token issued by verify-otp.
   */
  @Public()
  @UseGuards(RegistrationAuthGuard)
  @Post('register/request-email-otp')
  @Throttle(EMAIL_OTP_THROTTLE)
  @HttpCode(HttpStatus.OK)
  async requestRegistrationEmailOtp(
    @Req() req: { user: { id: string } },
    @Body() dto: RequestEmailOtpDto,
  ) {
    return this.authService.requestRegistrationEmailOtp(req.user.id, dto.email);
  }

  /**
   * POST /auth/register/verify-email-otp
   * Verifies the email OTP during registration and stores the verified email on the user record.
   * Requires the registration temp token issued by verify-otp.
   */
  @Public()
  @UseGuards(RegistrationAuthGuard)
  @Post('register/verify-email-otp')
  @Throttle(EMAIL_OTP_THROTTLE)
  @HttpCode(HttpStatus.OK)
  async verifyRegistrationEmailOtp(
    @Req() req: { user: { id: string } },
    @Body() dto: VerifyEmailOtpDto,
  ) {
    return this.authService.verifyRegistrationEmailOtp(
      req.user.id,
      dto.email,
      dto.otp,
    );
  }

  /**
   * POST /auth/refresh
   * Exchange a valid refresh token for a new access token.
   */
  @Public()
  @Post('refresh')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @HttpCode(HttpStatus.OK)
  async refresh(@Body() dto: RefreshTokenDto) {
    if (!dto?.refreshToken) {
      throw new BadRequestException('refreshToken is required');
    }
    return this.authService.refreshTokens(dto.refreshToken);
  }

  /**
   * GET /auth/me
   * Return the authenticated user's public profile.
   */
  @SkipConsentCheck()
  @UseGuards(JwtAuthGuard)
  @Get('me')
  @HttpCode(HttpStatus.OK)
  async me(@Req() req: AuthenticatedRequest) {
    const user = await this.authService.getProfile(req.user.id);
    return { user };
  }

  /**
   * PATCH /auth/me
   * Update the authenticated user's own profile (name, languagePreference).
   */
  @SkipConsentCheck()
  @UseGuards(JwtAuthGuard)
  @Patch('me')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @RateLimit(10, 60, 'auth_update_me')
  @HttpCode(HttpStatus.OK)
  async updateMe(
    @Req() req: AuthenticatedRequest,
    @Body() dto: UpdateMeDto,
  ) {
    const user = await this.authService.updateMe(req.user.id, dto);
    return { user };
  }

  /**
   * POST /auth/logout
   * Invalidates the current session by incrementing tokenVersion.
   * All previously issued tokens become invalid instantly.
   */
  @SkipConsentCheck()
  @UseGuards(JwtAuthGuard)
  @Post('logout')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @RateLimit(10, 60, 'auth_logout')
  @HttpCode(HttpStatus.OK)
  async logout(@Req() req: AuthenticatedRequest) {
    await this.authService.logout(req.user.id, req.user.sid);
    return { message: 'Logged out successfully' };
  }

  /**
   * GET /auth/check-username?username=rakesh42
   * Returns whether the username is available and suggests alternatives if not.
   * Redis-first for fast lookups; DB fallback on cache miss.
   */
  @Public()
  @Get('check-username')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @RateLimit(20, 60, 'auth_check_username')
  @HttpCode(HttpStatus.OK)
  async checkUsername(@Query('username') username: string) {
    if (!username || username.trim().length < 3) {
      throw new BadRequestException('Username must be at least 3 characters');
    }
    return this.authService.checkUsername(username);
  }

  /**
   * GET /auth/suggest-usernames?base=rakesh&limit=5
   * Returns suggested available usernames based on the given base string.
   */
  @Public()
  @Get('suggest-usernames')
  @Throttle({ default: { limit: 15, ttl: 60_000 } })
  @RateLimit(15, 60, 'auth_suggest_usernames')
  @HttpCode(HttpStatus.OK)
  async suggestUsernames(
    @Query('base') base: string,
    @Query('limit') limit = '5',
  ) {
    if (!base || base.trim().length < 2) {
      throw new BadRequestException('Base username must be at least 2 characters');
    }
    const parsedLimit = Math.min(Math.max(parseInt(limit, 10) || 5, 1), 10);
    const suggestions = await this.authService.suggestUsernames(base, parsedLimit);
    return { suggestions };
  }

  @Public()
  @Get('get-crops')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @HttpCode(HttpStatus.OK)
  async getCrops(){
    try{
          const resposne = await axios.get(`${process.env.REVIEWER_URI}/crops/get-all-crops-client`, 
      {
        headers:{
          'x-internal-api-key':process.env.REVIEW_SYSTEM_AUTH_KEY
        },
      }
    )
    return resposne.data
    }catch(err){
      console.error("Something went wrong", err);
      // Surface upstream failures instead of replying 200 with an empty body.
      throw new BadGatewayException('Unable to fetch crops');
    }
  }

  /**
   * POST /auth/sync-email
   * Sends an OTP to an email address the signed-in user wants to link.
   */
  @UseGuards(JwtAuthGuard)
  @Post('sync-email')
  @Throttle(EMAIL_OTP_THROTTLE)
  @HttpCode(HttpStatus.OK)
  async syncEmail(
    @Req() req: AuthenticatedRequest,
    @Body() dto: RequestEmailOtpDto,
  ) {
    return this.authService.requestEmailOtp(req.user.id, dto.email);
  }

  /**
   * POST /auth/verify-email-otp
   * Links the email address once the signed-in user confirms its OTP.
   */
  @UseGuards(JwtAuthGuard)
  @Post('verify-email-otp')
  @Throttle(EMAIL_OTP_THROTTLE)
  @HttpCode(HttpStatus.OK)
  async verifyEmailOtp(
    @Req() req: AuthenticatedRequest,
    @Body() dto: VerifyEmailOtpDto,
  ) {
    return this.authService.verifyEmailOtp(req.user.id, dto.email, dto.otp);
  }

  /**
   * POST /auth/preview-email-login-fallback
   * Returns the masked email a login code would be sent to, without sending one.
   */
  @Public()
  @Post('preview-email-login-fallback')
  @Throttle(EMAIL_OTP_THROTTLE)
  @HttpCode(HttpStatus.OK)
  async previewEmailLoginFallback(@Body() dto: EmailLoginFallbackDto) {
    return this.authService.previewEmailLoginFallback(dto.mobileNumber);
  }

  /**
   * POST /auth/request-email-login-fallback
   * Sends a login OTP to the verified email linked to a mobile number, for when
   * the mobile OTP cannot be delivered.
   */
  @Public()
  @Post('request-email-login-fallback')
  @Throttle(EMAIL_OTP_THROTTLE)
  @HttpCode(HttpStatus.OK)
  async requestEmailLoginFallback(@Body() dto: EmailLoginFallbackDto) {
    return this.authService.requestEmailLoginFallback(dto.mobileNumber);
  }

  /**
   * POST /auth/verify-email-login-fallback
   * Signs in with the email OTP. The response has the same shape as verify-otp.
   */
  @Public()
  @Post('verify-email-login-fallback')
  @Throttle(EMAIL_OTP_THROTTLE)
  @HttpCode(HttpStatus.OK)
  async verifyEmailLoginFallback(
    @Body() dto: VerifyOtpDto,
    @ReqMeta() meta?: RequestMeta,
  ) {
    return this.authService.verifyEmailLoginFallback(
      dto.mobileNumber,
      dto.otp,
      meta,
    );
  }
}


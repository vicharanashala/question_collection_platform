/**
 * Pre-configured rate limit presets derived from environment variables.
 *
 * Controllers apply these via @RateLimitPreset('SUBMISSION', 'action_name') so
 * limits stay in sync with ConfigService env vars without hardcoding numbers.
 */

import { ConfigService } from '@nestjs/config';

export interface RateLimitPresetConfig {
  limit: number;
  windowSeconds: number;
  /** Key prefix — either a static string or a function receiving { params, query, body, user }. */
  keyPrefix?: string | ((args: Record<string, unknown>) => string);
}

/** @deprecated Use RateLimitPresetConfig */
export type RateLimitPreset = RateLimitPresetConfig;

export interface RateLimitPresets {
  OTP: RateLimitPresetConfig;
  LOGIN: RateLimitPresetConfig;
  SUBMISSION: RateLimitPresetConfig;
  ADMIN: RateLimitPresetConfig;
  PUBLIC: RateLimitPresetConfig;
  WALLET: RateLimitPresetConfig;
  SPEECH: RateLimitPresetConfig;
  UPLOAD: RateLimitPresetConfig;
  EXPORT: RateLimitPresetConfig;
  ADMIN_SENSITIVE: RateLimitPresetConfig;
}

let _presets: RateLimitPresets | null = null;

/**
 * Initialize and return rate limit presets wired to ConfigService.
 * Cached after first call — safe to call repeatedly.
 */
export function getRateLimitPresets(configService: ConfigService): RateLimitPresets {
  if (_presets) return _presets;

  _presets = {
    OTP: {
      limit: configService.get<number>('redis.rateLimitOtpPerMin') ?? 3,
      windowSeconds: 60,
      keyPrefix: (args: Record<string, unknown>) => {
        const body = args.body as Record<string, unknown> | undefined;
        return `otp:${body?.mobileNumber ?? 'unknown'}`;
      },
    },
    LOGIN: {
      limit: configService.get<number>('redis.rateLimitLoginPerMin') ?? 5,
      windowSeconds: 60,
      keyPrefix: undefined,
    },
    SUBMISSION: {
      limit: configService.get<number>('redis.rateLimitSubmissionPerMin') ?? 10,
      windowSeconds: 60,
      keyPrefix: undefined,
    },
    ADMIN: {
      limit: configService.get<number>('redis.rateLimitAdminPerMin') ?? 100,
      windowSeconds: 60,
      keyPrefix: undefined,
    },
    PUBLIC: {
      limit: configService.get<number>('redis.rateLimitPublicPerMin') ?? 60,
      windowSeconds: 60,
      keyPrefix: undefined,
    },
    WALLET: {
      limit: configService.get<number>('redis.rateLimitWalletPerMin') ?? 5,
      windowSeconds: 60,
      keyPrefix: undefined,
    },
    SPEECH: {
      limit: configService.get<number>('redis.rateLimitSpeechPerMin') ?? 20,
      windowSeconds: 60,
      keyPrefix: undefined,
    },
    UPLOAD: {
      limit: configService.get<number>('redis.rateLimitUploadPerMin') ?? 15,
      windowSeconds: 60,
      keyPrefix: undefined,
    },
    EXPORT: {
      limit: configService.get<number>('redis.rateLimitExportPerMin') ?? 5,
      windowSeconds: 60,
      keyPrefix: undefined,
    },
    ADMIN_SENSITIVE: {
      limit: configService.get<number>('redis.rateLimitAdminSensitivePerMin') ?? 10,
      windowSeconds: 60,
      keyPrefix: undefined,
    },
  };

  return _presets;
}

import { SetMetadata } from '@nestjs/common';

export type RateLimitPresetName =
  | 'OTP'
  | 'LOGIN'
  | 'SUBMISSION'
  | 'ADMIN'
  | 'PUBLIC'
  | 'WALLET'
  | 'SPEECH'
  | 'UPLOAD'
  | 'EXPORT'
  | 'ADMIN_SENSITIVE';

export interface RateLimitMeta {
  limit?: number;
  windowSeconds?: number;
  preset?: RateLimitPresetName;
  /** Key prefix string, or a function that receives the full request context. */
  keyPrefix?: string | ((args: Record<string, unknown>) => string);
}

export const RATE_LIMIT_METADATA_KEY = 'rate_limit';
export const SKIP_RATE_LIMIT_METADATA_KEY = 'skip_rate_limit';

/**
 * Apply Redis/Mongo-backed rate limiting to an endpoint or controller.
 *
 * @param limit          Max requests allowed within the window.
 * @param windowSeconds  Time window in seconds.
 * @param keyPrefix      Optional. Pass a string for static keys, or a function for dynamic keys
 *                       (receives { params, query, body, user }). Falls back to inferring from route.
 */
export const RateLimit = (
  limit: number,
  windowSeconds: number,
  keyPrefix?: string | ((args: Record<string, unknown>) => string),
) =>
  SetMetadata(RATE_LIMIT_METADATA_KEY, {
    limit,
    windowSeconds,
    keyPrefix,
  } as RateLimitMeta);

/**
 * Apply a ConfigService-backed rate limit preset (defined in rate-limit-presets.ts)
 * to a route handler or controller.
 */
export const RateLimitPreset = (
  preset: RateLimitPresetName,
  keyPrefix?: string | ((args: Record<string, unknown>) => string),
) =>
  SetMetadata(RATE_LIMIT_METADATA_KEY, {
    preset,
    keyPrefix,
  } as RateLimitMeta);

/**
 * Opt a route handler out of a class-level @RateLimit() / @RateLimitPreset().
 */
export const SkipRateLimit = () => SetMetadata(SKIP_RATE_LIMIT_METADATA_KEY, true);

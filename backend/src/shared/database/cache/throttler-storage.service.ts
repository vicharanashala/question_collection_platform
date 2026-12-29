import { Injectable, Logger } from '@nestjs/common';
import { ThrottlerStorage } from '@nestjs/throttler';
import { ThrottlerStorageRecord } from '@nestjs/throttler/dist/throttler-storage-record.interface';
import { RateLimitCounterService } from './rate-limit-counter.service';

/**
 * Distributed @nestjs/throttler storage backed by RateLimitCounterService
 * (Redis when enabled, MongoDB fallback otherwise) so IP throttles hold across instances.
 */
@Injectable()
export class DistributedThrottlerStorage implements ThrottlerStorage {
  private readonly logger = new Logger(DistributedThrottlerStorage.name);

  constructor(private readonly counter: RateLimitCounterService) {}

  async increment(
    key: string,
    ttl: number,
    limit: number,
    _blockDuration: number,
    throttlerName: string,
  ): Promise<ThrottlerStorageRecord> {
    const windowSeconds = Math.max(1, Math.ceil(ttl / 1000));
    const namespacedKey = `throttle:${throttlerName}:${key}`;

    try {
      const { count, ttlSeconds } = await this.counter.hit(namespacedKey, windowSeconds);
      const isBlocked = count > limit;
      return {
        totalHits: count,
        timeToExpire: ttlSeconds,
        isBlocked,
        timeToBlockExpire: isBlocked ? ttlSeconds : 0,
      };
    } catch (err: unknown) {
      // Fail open so transient counter errors do not take down the API
      this.logger.warn(
        `[DistributedThrottlerStorage] counter error: ${(err as Error).message} — allowing request`,
      );
      return {
        totalHits: 1,
        timeToExpire: windowSeconds,
        isBlocked: false,
        timeToBlockExpire: 0,
      };
    }
  }
}

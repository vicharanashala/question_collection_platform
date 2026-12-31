import {
  Injectable,
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Logger,
  Inject,
  Optional,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { createHash } from 'crypto';
import { Request, Response } from 'express';
import { RateLimitCounterService } from '../rate-limit-counter.service';
import { rateLimitKey } from '../cache.keys';
import {
  RATE_LIMIT_METADATA_KEY,
  RateLimitMeta,
  SKIP_RATE_LIMIT_METADATA_KEY,
} from '../decorators/rate-limit.decorator';
import { RateLimitPresets } from '../rate-limit-presets';

@Injectable()
export class RateLimitGuard implements CanActivate {
  private readonly logger = new Logger(RateLimitGuard.name);

  constructor(
    private readonly counter: RateLimitCounterService,
    private readonly reflector: Reflector,
    @Optional()
    @Inject('RATE_LIMIT_PRESETS')
    private readonly presets?: RateLimitPresets,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    const skip = this.reflector.getAllAndOverride<boolean>(
      SKIP_RATE_LIMIT_METADATA_KEY,
      targets,
    );
    if (skip) return true;

    const rateLimitMeta = this.reflector.getAllAndOverride<RateLimitMeta | undefined>(
      RATE_LIMIT_METADATA_KEY,
      targets,
    );
    if (!rateLimitMeta) return true;

    const resolved = this.resolveMeta(rateLimitMeta);
    if (!resolved) return true;

    const { limit, windowSeconds, keyPrefix } = resolved;
    const request = context.switchToHttp().getRequest() as Request;
    const response = context.switchToHttp().getResponse() as Response;

    const key = this.buildKey(keyPrefix, request);

    try {
      // Counts through Redis when enabled and MongoDB otherwise, so limits hold across instances.
      const { count: current, ttlSeconds: ttlRemaining } = await this.counter.hit(
        key,
        windowSeconds,
      );
      const resetEpoch = Math.ceil(Date.now() / 1000) + ttlRemaining;

      response.setHeader('X-User-RateLimit-Limit', String(limit));
      response.setHeader('X-User-RateLimit-Remaining', String(Math.max(0, limit - current)));
      response.setHeader('X-User-RateLimit-Reset', String(resetEpoch));

      if (current > limit) {
        response.setHeader('Retry-After', String(ttlRemaining > 0 ? ttlRemaining : windowSeconds));
        throw new HttpException(
          'Too many requests. Please slow down.',
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }

      return true;
    } catch (err: unknown) {
      if (err instanceof HttpException) throw err;
      // Fail open if the backing counter store throws
      this.logger.warn(
        `[RateLimitGuard] counter error: ${(err as Error).message} — allowing request`,
      );
      return true;
    }
  }

  private resolveMeta(
    meta: RateLimitMeta,
  ): { limit: number; windowSeconds: number; keyPrefix?: RateLimitMeta['keyPrefix'] } | null {
    if (meta.preset) {
      const presetConfig = this.presets?.[meta.preset];
      if (!presetConfig) return null;
      return {
        limit: meta.limit ?? presetConfig.limit,
        windowSeconds: meta.windowSeconds ?? presetConfig.windowSeconds,
        keyPrefix: meta.keyPrefix ?? presetConfig.keyPrefix,
      };
    }

    if (meta.limit === undefined || meta.windowSeconds === undefined) {
      return null;
    }

    return {
      limit: meta.limit,
      windowSeconds: meta.windowSeconds,
      keyPrefix: meta.keyPrefix,
    };
  }

  private buildKey(
    keyPrefix: RateLimitMeta['keyPrefix'],
    request: Request,
  ): string {
    if (typeof keyPrefix === 'function') {
      const args: Record<string, unknown> = {
        ...request.params,
        ...request.query,
        body: request.body,
        user: (request as Request & { user?: { id: string | number } }).user,
      };
      return keyPrefix(args);
    }

    const action = keyPrefix ?? this.inferAction(request);
    const identifier = this.getIdentifier(request);
    return rateLimitKey(action, identifier);
  }

  private inferAction(request: Request): string {
    const method = request.method.toUpperCase();
    // Prefer Express route template (e.g. /admin/users/:id/suspend) so dynamic IDs
    // cannot fragment rate-limit buckets per resource ID.
    const routePath =
      typeof request.route?.path === 'string'
        ? `${request.baseUrl || ''}${request.route.path}`
        : request.path;
    const normalized = routePath.replace(/\/+/g, '/').replace(/^\/+/, '').replace(/\//g, ':');
    return `${method}:${normalized}`;
  }

  private getIdentifier(request: Request): string {
    const user = (request as Request & { user?: { id?: string | number } }).user;
    if (user?.id !== undefined && user.id !== null) {
      return `u${user.id}`;
    }

    // Scope service-to-service endpoints by a short hash of x-api-key rather than raw key or IP alone.
    const apiKey = request.headers['x-api-key'];
    if (typeof apiKey === 'string' && apiKey.length > 0) {
      const digest = createHash('sha256').update(apiKey).digest('hex').slice(0, 16);
      return `apikey:${digest}`;
    }

    // Rely on Express req.ip (respects app.set('trust proxy', 1)) rather than raw X-Forwarded-For.
    const ip = request.ip ?? request.socket?.remoteAddress ?? 'unknown';
    return `ip:${ip}`;
  }
}

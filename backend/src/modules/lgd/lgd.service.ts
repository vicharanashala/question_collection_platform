import { Injectable, Logger, InternalServerErrorException, BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AxiosError } from 'axios';
import axios from 'axios';

interface CachedData<T> {
  data: T;
  fetchedAt: number;
}

// Raw shapes returned by the reviewer service
interface ReviewerState {
  stateCode: number;
  stateNameEnglish: string;
}

interface ReviewerDistrict {
  districtCode: number;
  districtNameEnglish: string;
  stateCode: number;
}

interface ReviewerBlock {
  blockCode: number;
  blockNameEnglish: string;
  districtCode: number;
}

interface ReviewerVillage {
  villageCode: number;
  villageNameEnglish: string;
  blockCode: number;
  pincode: string;
}

interface ReviewerKvk {
  kvkId: string;
  kvkName: string;
  kvkAddress: string;
  districtCode: number;
  stateCode: number;
  latitude: number;
  longitude: number;
}

// Canonical snake_case shapes used internally and returned to callers
export interface LgdState {
  state_code: string;
  state_name_english: string;
}

export interface LgdDistrict {
  district_code: string;
  district_name_english: string;
  state_code: string;
}

export interface LgdSubDistrict {
  subdistrict_code: string;
  subdistrict_name_english: string;
  district_code: string;
}

export interface LgdVillage {
  villageCode: string;
  villageNameEnglish: string;
  subdistrictCode: string;
  pincode: string;
}

export interface LgdKvk {
  kvkCode: string;
  kvkName: string;
  kvkAddress: string;
  districtCode: string;
  stateCode: string;
  latitude: number;
  longitude: number;
}

@Injectable()
export class LgdService {
  private readonly logger = new Logger(LgdService.name);

  /** Base URL of the reviewer (LGD facade) service */
  private readonly reviewerUri: string;

  /** Sent as X-Internal-API-Key on every reviewer request */
  private readonly internalApiKey: string;

  /** Cache TTL in milliseconds, read from config */
  private readonly cacheTtlMs: number;

  /** Retry configuration */
  private readonly maxRetries: number;
  private readonly initialBackoffMs: number;
  /** Time budget for one lookup (all attempts) and for a single attempt */
  private readonly totalTimeoutMs: number;
  private readonly attemptTimeoutMs: number;

  /** Lookups currently running, keyed by URL, so concurrent callers share one upstream request */
  private readonly inFlight = new Map<string, Promise<unknown>>();

  /** Per-endpoint in-memory caches */
  private readonly statesCache = new Map<string, CachedData<LgdState[]>>();
  private readonly districtsCache = new Map<string, CachedData<LgdDistrict[]>>();
  private readonly subdistrictsCache = new Map<string, CachedData<LgdSubDistrict[]>>();
  private readonly villagesCache = new Map<string, CachedData<LgdVillage[]>>();
  private readonly kvksCache = new Map<string, CachedData<LgdKvk[]>>();

  constructor(private readonly configService: ConfigService) {
    // NestJS ConfigService namespaced under 'lgd' (from registerAs('lgd', …)),
    // with raw env as fallback when the config isn't loaded yet.
    this.reviewerUri =
      this.configService.get<string>('lgd.lgdReviewerUri') ||
      process.env.REVIEWER_URI ||
      '';

    this.internalApiKey =
      this.configService.get<string>("lgd.internalApiKey") ||
      process.env.REVIEW_SYSTEM_AUTH_KEY ||
      "";

    const ttlDays =
      this.configService.get<number>('lgd.cacheTtlDays') ??
      parseInt(process.env.LGD_CACHE_TTL_DAYS || '7', 10);
    this.cacheTtlMs = ttlDays * 86_400_000;

    this.maxRetries =
      this.configService.get<number>('lgd.maxRetries') ??
      parseInt(process.env.LGD_MAX_RETRIES || '3', 10);

    this.initialBackoffMs =
      this.configService.get<number>('lgd.initialBackoffMs') ??
      parseInt(process.env.LGD_INITIAL_BACKOFF_MS || '500', 10);

    this.totalTimeoutMs =
      this.configService.get<number>('lgd.totalTimeoutMs') ??
      parseInt(process.env.LGD_TOTAL_TIMEOUT_MS || '25000', 10);
    this.attemptTimeoutMs =
      this.configService.get<number>('lgd.attemptTimeoutMs') ??
      parseInt(process.env.LGD_ATTEMPT_TIMEOUT_MS || '8000', 10);

    this.logger.log(
      `LGD service initialised — reviewer: ${this.reviewerUri || '(not set)'}, cache TTL: ${ttlDays}d, retries: ${this.maxRetries}`,
    );
  }

  // ─── Private helpers ────────────────────────────────────────────────────────

  /**
   * Fetch a JSON array from the reviewer service, apply a transform, sort by
   * the given key, cache the result, and return it.
   *
   * @param url     Full URL to GET
   * @param cache   Map used for memoisation
   * @param cacheKey  Key into the cache Map (e.g. state code or 'all')
   * @param sortOn  Property name to sort by (locale-insensitive string sort)
   * @param transform  Mapper from raw reviewer shape to public shape
   */
  private async fetchThenCache<T, R>(
    url: string,
    cache: Map<string, CachedData<R[]>>,
    cacheKey: string,
    sortOn: keyof T,
    transform: (item: T) => R,
  ): Promise<R[]> {
    const cached = cache.get(cacheKey);
    if (this.isValid(cached)) {
      return cached!.data;
    }

    // Share one upstream request between callers asking for the same list at the same time.
    const pending = this.inFlight.get(url) as Promise<R[]> | undefined;
    if (pending) return pending;

    const lookup = this.fetchWithRetry<T>(url)
      .then((items) => {
        const sorted: R[] = [...items]
          .sort((a, b) => String(a[sortOn]).localeCompare(String(b[sortOn])))
          .map(transform);
        // An empty list is often a transient upstream glitch; don't pin it in the cache for days.
        if (sorted.length > 0) {
          cache.set(cacheKey, { data: sorted, fetchedAt: Date.now() });
          this.logger.log(`LGD cached ${sorted.length} records for key "${cacheKey}" (${url})`);
        }
        return sorted;
      })
      .catch((err) => {
        // Location lists rarely change, so an expired copy is better than an error.
        if (cached) {
          this.logger.warn(`LGD upstream failed for ${url}; serving cached data from ${new Date(cached.fetchedAt).toISOString()}`);
          return cached.data;
        }
        throw err;
      })
      .finally(() => this.inFlight.delete(url));

    this.inFlight.set(url, lookup);
    return lookup;
  }

  /**
   * GETs a JSON array from the reviewer service, retrying network failures with backoff
   * while staying inside the total time budget so the caller gets an answer before it gives up.
   */
  private async fetchWithRetry<T>(url: string): Promise<T[]> {
    const deadline = Date.now() + this.totalTimeoutMs;
    let lastError: unknown;

    for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
      const remainingMs = deadline - Date.now();
      if (remainingMs <= 0) break;

      try {
        const response = await axios.get<T[]>(url, {
          timeout: Math.min(this.attemptTimeoutMs, remainingMs),
          headers: { 'X-Internal-API-Key': this.internalApiKey },
        });
        if (!Array.isArray(response.data)) {
          throw new InternalServerErrorException(`LGD reviewer returned unexpected payload for ${url}`);
        }
        return response.data;
      } catch (err) {
        lastError = err;
        const isRetryable =
          err instanceof AxiosError &&
          (err.code === 'ECONNABORTED' ||
            err.code === 'ETIMEDOUT' ||
            err.code === 'ECONNRESET' ||
            err.code === 'ENOTFOUND' ||
            !err.response || // network error with no response
            err.response.status >= 500);
        const backoffMs = this.initialBackoffMs * Math.pow(2, attempt);
        const hasTimeForAnother = deadline - Date.now() > backoffMs + 1_000;

        if (!isRetryable || attempt === this.maxRetries || !hasTimeForAnother) break;

        this.logger.warn(
          `LGD fetch attempt ${attempt + 1}/${this.maxRetries + 1} failed for ${url}: ${err instanceof AxiosError ? err.code ?? err.response?.status : err}. Retrying in ${backoffMs}ms...`,
        );
        await this.sleep(backoffMs);
      }
    }

    throw lastError ?? new InternalServerErrorException(`LGD lookup timed out for ${url}`);
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  private isValid<T>(cached: CachedData<T> | undefined): boolean {
    return cached !== undefined && Date.now() - cached.fetchedAt < this.cacheTtlMs;
  }

  // ─── Public API ─────────────────────────────────────────────────────────────

  /** GET /lgd/states */
  async getStates(): Promise<LgdState[]> {
    if (!this.reviewerUri) {
      throw new InternalServerErrorException('LGD_REVIEWER_URI is not configured');
    }
    return this.fetchThenCache<ReviewerState, LgdState>(
      `${this.reviewerUri}/location/states`,
      this.statesCache,
      'all',
      'stateNameEnglish',
      (s) => ({
        state_code: String(s.stateCode),
        state_name_english: s.stateNameEnglish,
      }),
    );
  }

  private sanitizeLocationCode(code: string, paramName: string): string {
    const trimmed = String(code ?? '').trim();
    if (!/^[a-zA-Z0-9_-]{1,32}$/.test(trimmed)) {
      throw new BadRequestException(`Invalid ${paramName}`);
    }
    return encodeURIComponent(trimmed);
  }

  /** GET /lgd/districts?stateCode=… */
  async getDistricts(stateCode: string): Promise<LgdDistrict[]> {
    if (!this.reviewerUri) {
      throw new InternalServerErrorException('LGD_REVIEWER_URI is not configured');
    }
    const safeCode = this.sanitizeLocationCode(stateCode, 'stateCode');
    return this.fetchThenCache<ReviewerDistrict, LgdDistrict>(
      `${this.reviewerUri}/location/districts?stateCode=${safeCode}`,
      this.districtsCache,
      stateCode,
      'districtNameEnglish',
      (d) => ({
        district_code: String(d.districtCode),
        district_name_english: d.districtNameEnglish,
        state_code: String(d.stateCode),
      }),
    );
  }

  /** GET /lgd/subdistricts?districtCode=… */
  async getSubDistricts(districtCode: string): Promise<LgdSubDistrict[]> {
    if (!this.reviewerUri) {
      throw new InternalServerErrorException('LGD_REVIEWER_URI is not configured');
    }
    const safeCode = this.sanitizeLocationCode(districtCode, 'districtCode');
    return this.fetchThenCache<ReviewerBlock, LgdSubDistrict>(
      `${this.reviewerUri}/location/blocks?districtCode=${safeCode}`,
      this.subdistrictsCache,
      districtCode,
      'blockNameEnglish',
      (b) => ({
        subdistrict_code: String(b.blockCode),
        subdistrict_name_english: b.blockNameEnglish,
        district_code: String(b.districtCode),
      }),
    );
  }

  /** GET /lgd/villages?blockCode=… */
  async getVillages(blockCode: string): Promise<LgdVillage[]> {
    if (!this.reviewerUri) {
      throw new InternalServerErrorException('LGD_REVIEWER_URI is not configured');
    }
    const safeCode = this.sanitizeLocationCode(blockCode, 'blockCode');
    return this.fetchThenCache<ReviewerVillage, LgdVillage>(
      `${this.reviewerUri}/location/villages?blockCode=${safeCode}`,
      this.villagesCache,
      blockCode,
      'villageNameEnglish',
      (v) => ({
        villageCode: String(v.villageCode),
        villageNameEnglish: v.villageNameEnglish,
        subdistrictCode: String(v.blockCode),
        pincode: v.pincode,
      }),
    );
  }

  /** GET /lgd/kvks?districtCode=… */
  async getKvks(districtCode: string): Promise<LgdKvk[]> {
    if (!this.reviewerUri) {
      throw new InternalServerErrorException('LGD_REVIEWER_URI is not configured');
    }
    const safeCode = this.sanitizeLocationCode(districtCode, 'districtCode');
    return this.fetchThenCache<ReviewerKvk, LgdKvk>(
      `${this.reviewerUri}/location/kvks?districtCode=${safeCode}`,
      this.kvksCache,
      districtCode,
      'kvkName',
      (k) => ({
        kvkCode: k.kvkId,
        kvkName: k.kvkName,
        kvkAddress: k.kvkAddress,
        districtCode: String(k.districtCode),
        stateCode: String(k.stateCode),
        latitude: k.latitude,
        longitude: k.longitude,
      }),
    );
  }

  /** Invalidate all caches. Useful for admin tooling or cache-warming cron jobs. */
  clearCache(): void {
    this.statesCache.clear();
    this.districtsCache.clear();
    this.subdistrictsCache.clear();
    this.villagesCache.clear();
    this.kvksCache.clear();
    this.logger.log('LGD cache cleared');
  }
}
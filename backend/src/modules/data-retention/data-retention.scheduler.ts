import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from "@nestjs/common";
import { DataRetentionService } from "./data-retention.service";

// 02:00 AM IST (UTC+05:30) = 20:30 UTC of the previous calendar day.
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const TARGET_IST_HOUR = 2;
const TARGET_IST_MINUTE = 0;

/**
 * Computes milliseconds until the next 02:00 AM IST (Asia/Kolkata).
 */
export function msUntilNextIstRun(now = new Date()): number {
  const istNow = new Date(now.getTime() + IST_OFFSET_MS);
  const nextIst = new Date(istNow.getTime());
  nextIst.setUTCHours(TARGET_IST_HOUR, TARGET_IST_MINUTE, 0, 0);
  if (nextIst.getTime() <= istNow.getTime()) {
    nextIst.setUTCDate(nextIst.getUTCDate() + 1);
  }
  return Math.max(1_000, nextIst.getTime() - istNow.getTime());
}

/**
 * Lightweight zero-dependency daily scheduler that runs AnnaDatha's 180-day
 * DPDP & CERT-In retention purge at 02:00 AM IST on always-on Node instances.
 *
 * Pair with Cloud Scheduler calling `POST /internal/data-retention/run-purge`
 * when deployed on serverless platforms (e.g. Cloud Run) that scale to zero.
 */
@Injectable()
export class DataRetentionScheduler implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DataRetentionScheduler.name);
  private timer: ReturnType<typeof setTimeout> | null = null;
  private nextRunAt: Date | null = null;

  constructor(private readonly dataRetentionService: DataRetentionService) {}

  onModuleInit(): void {
    const disabled =
      process.env.RETENTION_CRON_ENABLED?.trim().toLowerCase() === "false" ||
      process.env.NODE_ENV === "test";
    if (disabled) {
      this.logger.log("DataRetentionScheduler disabled by environment config.");
      return;
    }
    this.scheduleNext();
  }

  onModuleDestroy(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  getNextRunAt(): string | null {
    return this.nextRunAt ? this.nextRunAt.toISOString() : null;
  }

  private scheduleNext(): void {
    const delayMs = msUntilNextIstRun();
    this.nextRunAt = new Date(Date.now() + delayMs);
    this.logger.log(
      `Scheduled next 180-day retention purge for ${this.nextRunAt.toISOString()} (02:00 AM IST)`,
    );

    this.timer = setTimeout(() => {
      void this.executeScheduledRun();
    }, delayMs);

    // Do not prevent graceful process shutdown or Jest termination.
    if (typeof this.timer.unref === "function") {
      this.timer.unref();
    }
  }

  private async executeScheduledRun(): Promise<void> {
    try {
      await this.dataRetentionService.runRetentionPurge({ dryRun: false });
    } catch (err) {
      this.logger.error(
        "Scheduled 180-day retention purge failed",
        err instanceof Error ? err.stack : String(err),
      );
    } finally {
      this.scheduleNext();
    }
  }
}

import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Logger,
  Post,
  Req,
  UseGuards,
} from "@nestjs/common";
import { timingSafeEqual } from "crypto";
import { Request } from "express";
import {
  ActorType,
  AuditAction,
  OutcomeStatus,
  UserRole,
} from "../../shared/classes/enums";
import { Public } from "../../shared/middleware/decorators/public.decorator";
import { Roles } from "../../shared/middleware/decorators/roles.decorator";
import { SkipConsentCheck } from "../../shared/middleware/decorators/skip-consent-check.decorator";
import { JwtAuthGuard } from "../../shared/middleware/guards/jwt-auth.guard";
import { RolesGuard } from "../../shared/middleware/guards/roles.guard";
import {
  ReqMeta,
  RequestMeta,
} from "@/shared/middleware/decorators/request-meta.decorator";
import { AuditService } from "../audit-logs/audit.service";
import { AuditLogDto } from "../audit-logs/dto/audit_log-dto";
import { DataRetentionService } from "./data-retention.service";
import { DataRetentionScheduler } from "./data-retention.scheduler";
import { DeleteMyAccountDto, RunRetentionPurgeDto } from "./dto";

interface AuthenticatedRequest extends Request {
  user: {
    id: string;
    role: string;
    name: string;
  };
}

@Controller()
export class DataRetentionController {
  constructor(
    private readonly dataRetentionService: DataRetentionService,
    private readonly dataRetentionScheduler: DataRetentionScheduler,
    private readonly auditService: AuditService,
    private readonly logger: Logger = new Logger(DataRetentionController.name),
  ) {}

  private async safeAudit(payload: AuditLogDto): Promise<void> {
    try {
      await this.auditService.createAuditLog({
        ...payload,
        changes: payload.changes ?? undefined,
        context: payload.context ?? undefined,
        outcome: payload.outcome ?? undefined,
      });
    } catch (e) {
      this.logger.error(
        "Failed to write data retention audit log",
        e instanceof Error ? e.stack : String(e),
      );
    }
  }

  // ─── Self-Service DPDP Right to Erasure (Public Users) ──────────────────────

  /**
   * GET /users/me/deletion-eligibility
   * Checks whether the authenticated user can immediately delete their account
   * (e.g. no pending/processing withdrawals) and summarizes retained anonymised items.
   * Marked @SkipConsentCheck so users who decline updated policies can still exercise erasure.
   */
  @SkipConsentCheck()
  @UseGuards(JwtAuthGuard)
  @Get("users/me/deletion-eligibility")
  @HttpCode(HttpStatus.OK)
  async getDeletionEligibility(@Req() req: AuthenticatedRequest) {
    return this.dataRetentionService.checkDeletionEligibility(req.user.id);
  }

  /**
   * POST /users/me/delete-account
   * Permanently deletes and anonymises the authenticated user's account under
   * Section 12(3) of the DPDP Act, 2023.
   */
  @SkipConsentCheck()
  @UseGuards(JwtAuthGuard)
  @Post("users/me/delete-account")
  @HttpCode(HttpStatus.OK)
  async deleteMyAccount(
    @Req() req: AuthenticatedRequest,
    @Body() dto: DeleteMyAccountDto,
    @ReqMeta() meta: RequestMeta,
  ) {
    if (dto.confirmationText.trim().toUpperCase() !== "DELETE") {
      throw new BadRequestException(
        'Please type "DELETE" to confirm permanent account deletion.',
      );
    }

    const base: AuditLogDto = {
      actionType: AuditAction.USER_SELF_DELETED,
      actor: {
        id: req.user.id,
        actorType: ActorType.USER,
        name: "Deleted User",
      },
      resource: {
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
      },
      context: {
        userId: req.user.id,
        reason: dto.reason?.trim() || null,
      },
    };

    try {
      const result = await this.dataRetentionService.eraseUserAccount(
        req.user.id,
        {
          deletedBy: "user",
          actorId: req.user.id,
          reason: dto.reason,
        },
      );
      await this.safeAudit({
        ...base,
        changes: {
          before: { isDeleted: false },
          after: {
            isDeleted: true,
            anonymizedAt: result.anonymizedAt,
            legalHoldExpiresAt: result.legalHoldExpiresAt,
            referenceId: result.referenceId,
          },
        },
        outcome: { status: OutcomeStatus.SUCCESS },
      });
      return result;
    } catch (err) {
      await this.safeAudit({
        ...base,
        outcome: {
          status: OutcomeStatus.FAILURE,
          errorMessage: err instanceof Error ? err.message : String(err),
        },
      });
      throw err;
    }
  }

  // ─── Super Admin Retention Management ───────────────────────────────────────

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  @Get("admin/data-retention/summary")
  @HttpCode(HttpStatus.OK)
  async getSummary() {
    const summary = await this.dataRetentionService.getRetentionSummary();
    return {
      ...summary,
      nextScheduledRunAt: this.dataRetentionScheduler.getNextRunAt(),
    };
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  @Post("admin/data-retention/run-purge")
  @HttpCode(HttpStatus.OK)
  async runPurgeAsAdmin(
    @Body() dto: RunRetentionPurgeDto,
    @Req() req: AuthenticatedRequest,
    @ReqMeta() meta: RequestMeta,
  ) {
    const dryRun = !!dto?.dryRun;
    const base: AuditLogDto = {
      actionType: AuditAction.RETENTION_PURGE_RUN,
      actor: {
        id: req.user.id,
        actorType: ActorType.SUPER_ADMIN,
        name: req.user.name,
      },
      resource: {
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
      },
      context: { trigger: "admin_manual", dryRun },
    };

    try {
      const result = await this.dataRetentionService.runRetentionPurge({
        dryRun,
      });
      if (!dryRun) {
        await this.safeAudit({
          ...base,
          changes: { before: {}, after: result as unknown as Record<string, unknown> },
          outcome: { status: OutcomeStatus.SUCCESS },
        });
      }
      return result;
    } catch (err) {
      await this.safeAudit({
        ...base,
        outcome: {
          status: OutcomeStatus.FAILURE,
          errorMessage: err instanceof Error ? err.message : String(err),
        },
      });
      throw err;
    }
  }

  // ─── Cloud Scheduler / External Cron Trigger ────────────────────────────────

  /**
   * POST /internal/data-retention/run-purge
   * Protected via shared secret header (`x-retention-cron-key`) matching
   * `RETENTION_CRON_SECRET` env var, for serverless schedulers such as Cloud Scheduler.
   */
  @Public()
  @Post("internal/data-retention/run-purge")
  @HttpCode(HttpStatus.OK)
  async runPurgeFromScheduler(
    @Headers("x-retention-cron-key") providedKey: string | undefined,
    @Body() dto: RunRetentionPurgeDto,
  ) {
    const expected = process.env.RETENTION_CRON_SECRET?.trim();
    if (!expected) {
      throw new ForbiddenException(
        "RETENTION_CRON_SECRET is not configured on this server.",
      );
    }
    const providedBuf = Buffer.from(providedKey ?? "");
    const expectedBuf = Buffer.from(expected);
    if (
      providedBuf.length !== expectedBuf.length ||
      !timingSafeEqual(providedBuf, expectedBuf)
    ) {
      throw new ForbiddenException("Invalid scheduler key");
    }

    return this.dataRetentionService.runRetentionPurge({
      dryRun: !!dto?.dryRun,
    });
  }
}

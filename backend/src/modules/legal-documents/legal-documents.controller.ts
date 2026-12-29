import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Logger,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import { Request } from "express";
import {
  ActorType,
  AuditAction,
  LegalDocumentType,
  OutcomeStatus,
  UserRole,
} from "../../shared/classes/enums";
import { Public } from "../../shared/middleware/decorators/public.decorator";
import { SkipConsentCheck } from "../../shared/middleware/decorators/skip-consent-check.decorator";
import { Roles } from "../../shared/middleware/decorators/roles.decorator";
import { JwtAuthGuard } from "../../shared/middleware/guards/jwt-auth.guard";
import { RolesGuard } from "../../shared/middleware/guards/roles.guard";
import { Cacheable } from "../../shared/database/cache/decorators/cacheable.decorator";
import { CacheInvalidate } from "../../shared/database/cache/decorators/cache-invalidate.decorator";
import { Throttle } from "@nestjs/throttler";
import { RateLimit } from "../../shared/database/cache/decorators/rate-limit.decorator";
import {
  ReqMeta,
  RequestMeta,
} from "@/shared/middleware/decorators/request-meta.decorator";
import { AuditService } from "../audit-logs/audit.service";
import { AuditLogDto } from "../audit-logs/dto/audit_log-dto";
import { LegalDocumentsService } from "./legal-documents.service";
import {
  AcceptLegalDocumentsDto,
  CreateLegalDocumentDto,
  ListLegalDocumentsQueryDto,
  PublishLegalDocumentDto,
  UpdateLegalDocumentDto,
} from "./dto";

interface AuthenticatedRequest extends Request {
  user: {
    id: string;
    role: string;
    name: string;
  };
}

@Controller()
export class LegalDocumentsController {
  constructor(
    private readonly legalDocumentsService: LegalDocumentsService,
    private readonly auditService: AuditService,
    private readonly logger: Logger = new Logger(LegalDocumentsController.name),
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
        "Failed to write legal document audit log",
        e instanceof Error ? e.stack : String(e),
      );
    }
  }

  // ─── Public & Authenticated End-User Endpoints ─────────────────────────────

  @Public()
  @Get("legal-documents/active")
  @Cacheable("legal_doc:active", 300)
  @HttpCode(HttpStatus.OK)
  async getActive() {
    return this.legalDocumentsService.getActive();
  }

  @Public()
  @Get("legal-documents/active/:type")
  @Cacheable("legal_doc:active_type", 300)
  @HttpCode(HttpStatus.OK)
  async getActiveByType(@Param("type") type: string) {
    if (
      type !== LegalDocumentType.TERMS &&
      type !== LegalDocumentType.PRIVACY
    ) {
      throw new BadRequestException('type must be "terms" or "privacy"');
    }
    return this.legalDocumentsService.getActiveByType(type);
  }

  @SkipConsentCheck()
  @UseGuards(JwtAuthGuard)
  @Get("legal-documents/consent-status")
  @HttpCode(HttpStatus.OK)
  async getConsentStatus(@Req() req: AuthenticatedRequest) {
    return this.legalDocumentsService.getConsentStatus(req.user.id);
  }

  @SkipConsentCheck()
  @UseGuards(JwtAuthGuard)
  @Post("legal-documents/accept")
  @Throttle({ default: { limit: 15, ttl: 60_000 } })
  @RateLimit(10, 60, "legal_docs_accept")
  @HttpCode(HttpStatus.OK)
  async acceptDocuments(
    @Req() req: AuthenticatedRequest,
    @Body() dto: AcceptLegalDocumentsDto,
    @ReqMeta() meta?: RequestMeta,
  ) {
    return this.legalDocumentsService.acceptDocuments(req.user.id, dto.types, {
      ipAddress: meta?.ipAddress ?? req.ip ?? null,
      userAgent: req.headers["user-agent"] ?? null,
    });
  }

  // ─── Super Admin Management Endpoints ──────────────────────────────────────

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  @Get("admin/legal-documents")
  @HttpCode(HttpStatus.OK)
  async list(@Query() query: ListLegalDocumentsQueryDto) {
    return this.legalDocumentsService.list(query);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  @Get("admin/legal-documents/:id")
  @HttpCode(HttpStatus.OK)
  async findById(@Param("id") id: string) {
    return this.legalDocumentsService.findById(id);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  @Post("admin/legal-documents")
  @HttpCode(HttpStatus.CREATED)
  @CacheInvalidate("legal_doc:*")
  async create(
    @Body() dto: CreateLegalDocumentDto,
    @Req() req: AuthenticatedRequest,
    @ReqMeta() meta: RequestMeta,
  ) {
    const base: AuditLogDto = {
      actionType: AuditAction.LEGAL_DOC_CREATED,
      actor: {
        id: req.user.id,
        actorType: ActorType.SUPER_ADMIN,
        name: req.user.name,
      },
      resource: {
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
      },
      context: { type: dto.type, version: dto.version },
    };

    try {
      const created = await this.legalDocumentsService.create(dto, req.user.id);
      await this.safeAudit({
        ...base,
        changes: {
          before: {},
          after: { id: created.id, type: created.type, version: created.version, status: created.status },
        },
        outcome: { status: OutcomeStatus.SUCCESS },
      });
      return created;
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

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  @Patch("admin/legal-documents/:id")
  @HttpCode(HttpStatus.OK)
  @CacheInvalidate("legal_doc:*")
  async update(
    @Param("id") id: string,
    @Body() dto: UpdateLegalDocumentDto,
    @Req() req: AuthenticatedRequest,
    @ReqMeta() meta: RequestMeta,
  ) {
    const base: AuditLogDto = {
      actionType: AuditAction.LEGAL_DOC_UPDATED,
      actor: {
        id: req.user.id,
        actorType: ActorType.SUPER_ADMIN,
        name: req.user.name,
      },
      resource: {
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
      },
      context: { documentId: id },
    };

    try {
      const updated = await this.legalDocumentsService.update(
        id,
        dto,
        req.user.id,
      );
      await this.safeAudit({
        ...base,
        changes: {
          before: {},
          after: {
            id: updated.id,
            type: updated.type,
            version: updated.version,
            status: updated.status,
            sectionsCount: updated.sections.length,
          },
        },
        outcome: { status: OutcomeStatus.SUCCESS },
      });
      return updated;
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

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  @Post("admin/legal-documents/:id/publish")
  @HttpCode(HttpStatus.OK)
  @CacheInvalidate("legal_doc:*")
  async publish(
    @Param("id") id: string,
    @Body() dto: PublishLegalDocumentDto,
    @Req() req: AuthenticatedRequest,
    @ReqMeta() meta: RequestMeta,
  ) {
    const base: AuditLogDto = {
      actionType: AuditAction.LEGAL_DOC_PUBLISHED,
      actor: {
        id: req.user.id,
        actorType: ActorType.SUPER_ADMIN,
        name: req.user.name,
      },
      resource: {
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
      },
      context: { documentId: id },
    };

    try {
      const published = await this.legalDocumentsService.publish(
        id,
        req.user.id,
        dto,
      );
      await this.safeAudit({
        ...base,
        changes: {
          before: { status: "draft" },
          after: {
            id: published.id,
            type: published.type,
            version: published.version,
            status: published.status,
            requiresReconsent: published.requiresReconsent,
          },
        },
        outcome: { status: OutcomeStatus.SUCCESS },
      });
      return published;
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

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  @Delete("admin/legal-documents/:id")
  @HttpCode(HttpStatus.OK)
  @CacheInvalidate("legal_doc:*")
  async remove(
    @Param("id") id: string,
    @Req() req: AuthenticatedRequest,
    @ReqMeta() meta: RequestMeta,
  ) {
    const base: AuditLogDto = {
      actionType: AuditAction.LEGAL_DOC_DELETED,
      actor: {
        id: req.user.id,
        actorType: ActorType.SUPER_ADMIN,
        name: req.user.name,
      },
      resource: {
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
      },
      context: { documentId: id },
    };

    try {
      const result = await this.legalDocumentsService.remove(id, req.user.id);
      await this.safeAudit({
        ...base,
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
}

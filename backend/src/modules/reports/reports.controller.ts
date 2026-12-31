import {
  Controller,
  Get,
  Post,
  Patch,
  Param,
  Query,
  Body,
  UseGuards,
  HttpCode,
  HttpStatus,
  Req,
  NotFoundException,
  Logger,
} from '@nestjs/common';
import { Request } from 'express';
import { ReportsService } from './reports.service';
import {
  CreateReportDto,
  ReplyReportDto,
  ListReportsDto,
  UpdateReportStatusDto,
  UpdateReportPriorityDto,
} from './dto';
import { JwtAuthGuard } from '../../shared/middleware/guards/jwt-auth.guard';
import { RolesGuard } from '../../shared/middleware/guards/roles.guard';
import { Throttle } from '@nestjs/throttler';
import { RateLimit } from '../../shared/database/cache/decorators/rate-limit.decorator';
import { Roles } from '../../shared/middleware/decorators/roles.decorator';
import { UserRole, ReportStatus, ReportPriority, ActorType, AuditAction, OutcomeStatus } from '../../shared/classes/enums';
import { AuditService } from '../audit-logs/audit.service';
import { AuditLogDto } from '../audit-logs/dto/audit_log-dto';
import { ReqMeta, RequestMeta } from '@/shared/middleware/decorators/request-meta.decorator';

interface AuthenticatedRequest extends Request {
  user: { id: string; role: string; name: string };
}

@Controller('reports')
@UseGuards(JwtAuthGuard, RolesGuard)
export class ReportsController {
  constructor(private readonly reportsService: ReportsService, private readonly auditService: AuditService, private readonly logger: Logger = new Logger(ReportsController.name)) {}

    private toActorType(role: UserRole): ActorType {
    switch (role) {
      case UserRole.SUPER_ADMIN: return ActorType.SUPER_ADMIN;
      case UserRole.ADMIN:       return ActorType.ADMIN;
      case UserRole.FINANCE:     return ActorType.FINANCE;
      default:                   return ActorType.CURATOR;
    }
  }
  
  private async safeAudit(payload: AuditLogDto) {
      try {
        await this.auditService.createAuditLog({
          ...payload,
          changes: payload.changes ?? undefined,
          context: payload.context ?? undefined,
          outcome: payload.outcome ?? undefined,
        });
      } catch (e) {
        this.logger.error(
          "Failed to write audit log",
          e instanceof Error ? e.stack : String(e),
        );
      }
    }

  private reportSnapshot(report: unknown): Record<string, unknown> {
    if (!report || typeof report !== 'object') return {};
    const value = report as Record<string, unknown>;
    return {
      id: value.id ?? value._id,
      title: value.title,
      description: value.description,
      category: value.category,
      status: value.status,
      priority: value.priority,
      relatedEntityId: value.relatedEntityId,
      relatedEntityType: value.relatedEntityType,
    };
  }

  private auditBase(
    actionType: AuditAction,
    req: AuthenticatedRequest,
    meta: RequestMeta,
    context: Record<string, unknown>,
  ): AuditLogDto {
    return {
      actionType,
      actor: {
        id: req.user.id,
        actorType: this.toActorType(req.user.role as UserRole),
        name: req.user.name,
      },
      resource: { requestId: meta.requestId, ipAddress: meta.ipAddress },
      context,
    };
  }

  // ─── User routes ──────────────────────────────────────────────────────────

  /** Submit a new report (any authenticated user) */
  @Post()
  @Throttle({ default: { limit: 15, ttl: 60_000 } })
  @RateLimit(5, 60, 'report_create')
  @HttpCode(HttpStatus.CREATED)
  async createReport(
    @Body() dto: CreateReportDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const report = await this.reportsService.createReport(req.user.id, dto);
    return { id: report._id.toString(), message: 'Report submitted successfully' };
  }

  /** Get a single report belonging to the current user */
  @Get('my/:id')
  @HttpCode(HttpStatus.OK)
  async getMyReport(
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
  ) {
    const report = await this.reportsService.getMyReport(req.user.id, id);
    if (!report) {
      throw new NotFoundException('Report not found');
    }
    return report;
  }

  /** Get current user's own reports */
  @Get('my')
  @HttpCode(HttpStatus.OK)
  async getMyReports(
    @Req() req: AuthenticatedRequest,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.reportsService.getMyReports(
      req.user.id,
      page ? parseInt(page, 10) : 1,
      limit ? parseInt(limit, 10) : 20,
    );
  }

  // ─── Admin routes ─────────────────────────────────────────────────────────

  /** List all reports with optional filters */
  @Get()
  @Roles(UserRole.ADMIN, UserRole.SUPER_ADMIN, UserRole.CURATOR, UserRole.FINANCE)
  @HttpCode(HttpStatus.OK)
  async listReports(@Query() dto: ListReportsDto) {
    return this.reportsService.listReports(dto);
  }

  /** Status tab counts for the staff Reports page */
  @Get('counts')
  @Roles(UserRole.ADMIN, UserRole.SUPER_ADMIN, UserRole.CURATOR, UserRole.FINANCE)
  @HttpCode(HttpStatus.OK)
  async getReportCounts() {
    return this.reportsService.getStatusCounts();
  }

  /** Get a single report with its reply thread */
  @Get(':id')
  @Roles(UserRole.ADMIN, UserRole.SUPER_ADMIN, UserRole.CURATOR, UserRole.FINANCE)
  @HttpCode(HttpStatus.OK)
  async getReport(@Param('id') id: string) {
    const report = await this.reportsService.getReport(id);
    if (!report) {
      return { message: 'Report not found' };
    }
    return report;
  }

  /** Update report status */
  @Patch(':id/status')
  @Roles(UserRole.ADMIN, UserRole.SUPER_ADMIN, UserRole.CURATOR, UserRole.FINANCE)
  @HttpCode(HttpStatus.OK)
  async updateStatus(
    @Param('id') id: string,
    @Body() body: UpdateReportStatusDto,
    @Req() req: AuthenticatedRequest,
    @ReqMeta() meta: RequestMeta,
  ) {
    const base = this.auditBase(AuditAction.UPDATE_REPORT, req, meta, {
      reportId: id,
      operation: 'status_changed',
      status: body.status,
    });
    let before: Record<string, unknown> = {};
    try {
      before = this.reportSnapshot(await this.reportsService.getReport(id));
      const report = await this.reportsService.updateStatus(id, body.status);
      await this.safeAudit({
        ...base,
        changes: { before, after: this.reportSnapshot(await this.reportsService.getReport(id)) },
        outcome: { status: OutcomeStatus.SUCCESS },
      });
      return { id: report._id.toString(), status: report.status, message: 'Status updated' };
    } catch (err) {
      await this.safeAudit({
        ...base,
        changes: { before, after: before },
        outcome: { status: OutcomeStatus.FAILURE, errorMessage: err instanceof Error ? err.message : String(err) },
      });
      throw err;
    }
  }

  /** Update report priority */
  @Patch(':id/priority')
  @Roles(UserRole.ADMIN, UserRole.SUPER_ADMIN, UserRole.CURATOR, UserRole.FINANCE)
  @HttpCode(HttpStatus.OK)
  async updatePriority(
    @Param('id') id: string,
    @Body() body: UpdateReportPriorityDto,
    @Req() req: AuthenticatedRequest,
    @ReqMeta() meta: RequestMeta,
  ) {
    const base = this.auditBase(AuditAction.UPDATE_REPORT, req, meta, {
      reportId: id,
      operation: 'priority_changed',
      priority: body.priority,
    });
    let before: Record<string, unknown> = {};
    try {
      before = this.reportSnapshot(await this.reportsService.getReport(id));
      const report = await this.reportsService.updatePriority(id, body.priority);
      await this.safeAudit({
        ...base,
        changes: { before, after: this.reportSnapshot(await this.reportsService.getReport(id)) },
        outcome: { status: OutcomeStatus.SUCCESS },
      });
      return { id: report._id.toString(), priority: report.priority, message: 'Priority updated' };
    } catch (err) {
      await this.safeAudit({
        ...base,
        changes: { before, after: before },
        outcome: { status: OutcomeStatus.FAILURE, errorMessage: err instanceof Error ? err.message : String(err) },
      });
      throw err;
    }
  }

  /** Add a reply to a report */
  @Post(':id/replies')
  @Roles(UserRole.ADMIN, UserRole.SUPER_ADMIN, UserRole.CURATOR, UserRole.FINANCE)
  @HttpCode(HttpStatus.CREATED)
  async addReply(
    @Param('id') id: string,
    @Body() dto: ReplyReportDto,
    @Req() req: AuthenticatedRequest,
    @ReqMeta() meta: RequestMeta,
  ) {
    const base = this.auditBase(AuditAction.REPORT_REPLIED, req, meta, {
      reportId: id,
      message: dto.message,
    });
    let before: Record<string, unknown> = {};
    try {
      before = this.reportSnapshot(await this.reportsService.getReport(id));
      const reply = await this.reportsService.addReply(id, req.user.id, dto);
      await this.safeAudit({
        ...base,
        context: { ...base.context, replyId: reply._id.toString() },
        changes: { before, after: this.reportSnapshot(await this.reportsService.getReport(id)) },
        outcome: { status: OutcomeStatus.SUCCESS },
      });
      return { id: reply._id.toString(), message: 'Reply sent' };
    } catch (err) {
      await this.safeAudit({
        ...base,
        changes: { before, after: before },
        outcome: { status: OutcomeStatus.FAILURE, errorMessage: err instanceof Error ? err.message : String(err) },
      });
      throw err;
    }
  }
}

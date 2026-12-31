import { resolveUserIdScope } from '../../shared/utils/anveshan-mode.util';
import { Injectable, Inject, NotFoundException, ForbiddenException } from '@nestjs/common';
import {
  IReportRepository,
  IReportReplyRepository,
  INotificationRepository,
  IUserRepository,
  REPOSITORY_TOKENS,
} from '../../shared/database/repositories';
import { CreateReportDto, ReplyReportDto, ListReportsDto } from './dto';
import {
  ReportStatus,
  ReportPriority,
  UserRole,
  NotificationType,
  NotificationTriggerType,
} from '../../shared/classes/enums';
// import { Report } from '../../shared/database/entities/report.entity';
// import { ReportReply } from '../../shared/database/entities/report-reply.entity';

import { Report } from '@/shared/database/mongodb/schemas/report.schema';
import { ReportReply } from '@/shared/database/mongodb/schemas/report-reply.schema';
import { Types } from 'mongoose';

@Injectable()
export class ReportsService {
  constructor(
    @Inject(REPOSITORY_TOKENS.Report)
    private readonly reportRepo: IReportRepository,
    @Inject(REPOSITORY_TOKENS.ReportReply)
    private readonly replyRepo: IReportReplyRepository,
    @Inject(REPOSITORY_TOKENS.Notification)
    private readonly notificationRepo: INotificationRepository,
    @Inject(REPOSITORY_TOKENS.User)
    private readonly userRepo: IUserRepository,
  ) {}

  // ─── User-facing ──────────────────────────────────────────────────────────

  async getStatusCounts() {
    const [open, in_progress, resolved, closed] = await Promise.all([
      this.reportRepo.count({ status: ReportStatus.OPEN } as never),
      this.reportRepo.count({ status: ReportStatus.IN_PROGRESS } as never),
      this.reportRepo.count({ status: ReportStatus.RESOLVED } as never),
      this.reportRepo.count({ status: ReportStatus.CLOSED } as never),
    ]);
    return { open, in_progress, resolved: resolved + closed, closed };
  }

  async createReport(userId: string, dto: CreateReportDto): Promise<Report> {
    const saved = await this.reportRepo.create({
      userId,
      title: dto.title,
      description: dto.description,
      category: dto.category,
      relatedEntityId: dto.relatedEntityId ?? null,
      relatedEntityType: dto.relatedEntityType ?? null,
    } as never);

    return saved;
  }

  async getMyReport(userId: string, reportId: string): Promise<unknown | null> {
    const { Types } = require('mongoose');
    if (!Types.ObjectId.isValid(reportId)) return null;
    const oid = new Types.ObjectId(reportId);
    const user = await this.userRepo.findById(userId);
    if (user?.isDeleted) throw new ForbiddenException('Unable to show user report because it is deleted.');
    // Same aggregation pattern as getReport() below (with an added userId ownership
    // match) — a plain .where('a = :x AND b = :y', ...) compound condition isn't one
    // of the patterns the Mongo query builder's SQL-string translator recognizes, so
    // it silently produced an unmatchable filter and this always returned null.
    const pipeline: Record<string, unknown>[] = [
      { $match: { _id: oid, userId } },
      { $addFields: { idStr: { $toString: '$_id' } } },
      {
        $lookup: {
          from: 'report_replies',
          localField: 'idStr',
          foreignField: 'reportId',
          as: 'repliesArr',
        },
      },
      // repliesArr[].adminId is stored as a string but users._id is an ObjectId —
      // a plain localField/foreignField $lookup requires matching types, so convert
      // first (mirrors the $toObjectId pattern used for userIdOid above).
      {
        $addFields: {
          repliesArr: {
            $map: {
              input: '$repliesArr',
              as: 'x',
              in: {
                $mergeObjects: [
                  '$$x',
                  { adminIdOid: { $convert: { input: '$$x.adminId', to: 'objectId', onError: null, onNull: null } } },
                ],
              },
            },
          },
        },
      },
      {
        $lookup: {
          from: 'users',
          localField: 'repliesArr.adminIdOid',
          foreignField: '_id',
          as: 'repliesAdminArr',
        },
      },
      {
        $project: {
          _id: 1,
          userId: 1,
          title: 1,
          description: 1,
          category: 1,
          status: 1,
          priority: 1,
          relatedEntityId: 1,
          relatedEntityType: 1,
          createdAt: 1,
          updatedAt: 1,
          replies: {
            $map: {
              input: '$repliesArr',
              as: 'r',
              in: {
                id: { $toString: '$$r._id' },
                message: '$$r.message',
                createdAt: '$$r.createdAt',
                admin: {
                  $let: {
                    vars: {
                      adminMatch: {
                        $arrayElemAt: [
                          {
                            $filter: {
                              input: '$repliesAdminArr',
                              cond: { $eq: [{ $toString: '$$this._id' }, '$$r.adminId'] },
                            },
                          },
                          0,
                        ],
                      },
                    },
                    in: {
                      id: { $toString: '$$adminMatch._id' },
                      name: '$$adminMatch.name',
                    },
                  },
                },
              },
            },
          },
        },
      },
      { $sort: { createdAt: 1 } as Record<string, 1 | -1> },
    ];

    const results = await (this.reportRepo as unknown as { _model: { aggregate: (p: unknown) => { exec: () => Promise<unknown[]> } } })
      ._model.aggregate(pipeline).exec();

    if (!results.length) return null;

    const r = results[0] as Record<string, unknown>;
    const { _id, ...rest } = r;
    return { ...rest, id: String(_id) };
  }

  async getMyReports(userId: string, page = 1, limit = 20) {
    const offset = (page - 1) * limit;
    const { data: items, total } = await this.reportRepo.findAndCount(
      { userId } as never,
      { pagination: { page, limit, sort: { createdAt: -1 } } },
    );
    return {
      items,
      total,
      page,
      limit,
      pages: Math.ceil(total / limit),
    };
  }

  // ─── Admin-facing ─────────────────────────────────────────────────────────

  async listReports(dto: ListReportsDto) {
    const page = dto.page ?? 1;
    const limit = Math.min(dto.limit ?? 20, 100);
    const offset = (page - 1) * limit;

    // Build the base filter
    const match: Record<string, unknown> = {isDeleted: { $ne: true }};
    if (dto.status) match.status = dto.status;
    if (dto.category) match.category = dto.category;
    if (dto.priority) match.priority = dto.priority;
    const userScope = await resolveUserIdScope(this.userRepo, dto);
    if (userScope) match.userId = userScope;

    // MongoDB aggregation pipeline with $lookup for user
    // NOTE: reports.userId is stored as a string while users._id is ObjectId,
    // so we must $convert to ObjectId before the $lookup.
    const pipeline: Record<string, unknown>[] = [
      { $match: match },
      { $addFields: { userIdOid: { $toObjectId: '$userId' } } },
      {
        $lookup: {
          from: 'users',
          localField: 'userIdOid',
          foreignField: '_id',
          as: 'userArr',
        },
      },
      { $unwind: { path: '$userArr', preserveNullAndEmptyArrays: true } },
      {
        $project: {
          _id: 1,
          id: { $toString: '$_id' },
          userId: 1,
          title: 1,
          description: 1,
          category: 1,
          status: 1,
          priority: 1,
          relatedEntityId: 1,
          relatedEntityType: 1,
          createdAt: 1,
          updatedAt: 1,
          'user.id': { $toString: '$userArr._id' },
          'user.name': '$userArr.name',
          'user.mobileNumber': '$userArr.mobileNumber',
          'user.isTester': { $eq: ['$userArr.is_tester', true] },
        },
      },
      { $sort: { createdAt: -1 } as Record<string, 1 | -1> },
      { $skip: offset },
      { $limit: limit },
    ];

    // Run pipeline + count separately
    const [items, total] = await Promise.all([
      (this.reportRepo as unknown as { _model: { aggregate: (p: unknown) => { exec: () => Promise<unknown[]> } } })
        ._model.aggregate(pipeline).exec(),
      this.reportRepo.count(match),
    ]);

    // Normalise _id → id
    const normalised = (items as Record<string, unknown>[]).map((r) => ({
      ...r,
      id: String(r._id),
      _id: undefined,
    }));

    return { items: normalised, total, page, limit, pages: Math.ceil(total / limit) };
  }

  async getReport(reportId: string): Promise<unknown | null> {
    if (!Types.ObjectId.isValid(reportId)) return null;
    const oid = new Types.ObjectId(reportId);

    // NOTE: reports.userId is stored as a string while users._id is ObjectId.
    // report_replies.reportId is an ObjectId (not a string).
    const pipeline: Record<string, unknown>[] = [
      { $match: { _id: oid } },
      { $addFields: { userIdOid: { $toObjectId: '$userId' } } },
      {
        $lookup: {
          from: 'users',
          localField: 'userIdOid',
          foreignField: '_id',
          as: 'userArr',
        },
      },
      { $unwind: { path: '$userArr', preserveNullAndEmptyArrays: true } },
      { $addFields: { idStr: { $toString: '$_id' } } },
      {
        $lookup: {
          from: 'report_replies',
          localField: 'idStr',
          foreignField: 'reportId',
          as: 'repliesArr',
        },
      },
      // repliesArr[].adminId is stored as a string but users._id is an ObjectId —
      // a plain localField/foreignField $lookup requires matching types, so convert
      // first (mirrors the $toObjectId pattern used for userIdOid above).
      {
        $addFields: {
          repliesArr: {
            $map: {
              input: '$repliesArr',
              as: 'x',
              in: {
                $mergeObjects: [
                  '$$x',
                  { adminIdOid: { $convert: { input: '$$x.adminId', to: 'objectId', onError: null, onNull: null } } },
                ],
              },
            },
          },
        },
      },
      {
        $lookup: {
          from: 'users',
          localField: 'repliesArr.adminIdOid',
          foreignField: '_id',
          as: 'repliesAdminArr',
        },
      },
      {
        $project: {
          _id: 1,
          userId: 1,
          title: 1,
          description: 1,
          category: 1,
          status: 1,
          priority: 1,
          relatedEntityId: 1,
          relatedEntityType: 1,
          createdAt: 1,
          updatedAt: 1,
          'user.id': { $toString: '$userArr._id' },
          'user.name': '$userArr.name',
          'user.mobileNumber': '$userArr.mobileNumber',
          replies: {
            $map: {
              input: '$repliesArr',
              as: 'r',
              in: {
                id: { $toString: '$$r._id' },
                message: '$$r.message',
                createdAt: '$$r.createdAt',
                admin: {
                  $let: {
                    vars: {
                      adminMatch: {
                        $arrayElemAt: [
                          {
                            $filter: {
                              input: '$repliesAdminArr',
                              cond: { $eq: [{ $toString: '$$this._id' }, '$$r.adminId'] },
                            },
                          },
                          0,
                        ],
                      },
                    },
                    in: {
                      id: { $toString: '$$adminMatch._id' },
                      name: '$$adminMatch.name',
                    },
                  },
                },
              },
            },
          },
        },
      },
      { $sort: { createdAt: 1 } as Record<string, 1 | -1> },
    ];

    const results = await (this.reportRepo as unknown as { _model: { aggregate: (p: unknown) => { exec: () => Promise<unknown[]> } } })
      ._model.aggregate(pipeline).exec();

    if (!results.length) return null;

    const r = results[0] as Record<string, unknown>;
    // id is already in the projection; clean up _id
    const { _id, ...rest } = r;
    return { ...rest, id: String(_id) };
  }

  async updateStatus(
    reportId: string,
    status: ReportStatus,
  ): Promise<Report> {
    if (!Types.ObjectId.isValid(reportId)) throw new NotFoundException('Report not found');
    const report = await this.reportRepo.findOne({ id: reportId } as never);
    if (!report) throw new NotFoundException('Report not found');
    const oldStatus = (report as { status: ReportStatus }).status;
    (report as { status: ReportStatus }).status = status;
    const saved = await this.reportRepo.save(report);

    if (status === ReportStatus.CLOSED) {
      await this.sendReportClosedNotification(saved as never, (saved as { title: string }).title);
    }

    return saved;
  }

  private async sendReportClosedNotification(
    report: unknown,
    reportTitle: string,
  ): Promise<void> {
    const title = 'Your report has been closed';
    const body = reportTitle.length > 80 ? reportTitle.slice(0, 77) + '...' : reportTitle;
    const reportId = (report as { id: string }).id;
    const userId = (report as { userId: string }).userId;

    await this.notificationRepo.create({
      userId,
      type: NotificationType.REPORT_CLOSED,
      triggerType: NotificationTriggerType.REPORT,
      title,
      body,
      data: { reportId },
    } as never);

    await this.sendPushNotification(userId, { title, body, data: { reportId } });
  }

  async updatePriority(
    reportId: string,
    priority: ReportPriority,
  ): Promise<Report> {
    if (!Types.ObjectId.isValid(reportId)) throw new NotFoundException('Report not found');
    const report = await this.reportRepo.findOne({ id: reportId } as never);
    if (!report) throw new NotFoundException('Report not found');
    const oldPriority = (report as { priority: ReportPriority }).priority;
    (report as { priority: ReportPriority }).priority = priority;
    const saved = await this.reportRepo.save(report);

    return saved;
  }

  // async addReply(
  //   reportId: string,
  //   adminId: string,
  //   dto: ReplyReportDto,
  // ): Promise<ReportReply> {
  //   const report = await this.reportRepo.findOne({ id: reportId } as never);
  //   if (!report) throw new Error('Report not found');

  //   const savedReply = await this.replyRepo.create({
  //     reportId,
  //     adminId,
  //     message: dto.message,
  //   } as never);

  //   if ((report as { status: ReportStatus }).status === ReportStatus.OPEN) {
  //     (report as { status: ReportStatus }).status = ReportStatus.IN_PROGRESS;
  //     await this.reportRepo.save(report);
  //   }

  //   const body = dto.message.length > 100 ? dto.message.slice(0, 97) + '...' : dto.message;
  //   const userId = (report as { userId: string }).userId;

  //   await this.notificationRepo.create({
  //     userId,
  //     type: NotificationType.REPORT_REPLY,
  //     triggerType: NotificationTriggerType.REPORT,
  //     title: 'Your report has been replied to',
  //     body,
  //     data: { reportId, replyId: (savedReply as { id: string }).id },
  //   } as never);

  //   await this.sendPushNotification(userId, {
  //     title: 'Your report has been replied to',
  //     body,
  //     data: { reportId, replyId: (savedReply as { id: string }).id },
  //   });

  //   return savedReply;
  // }

  async addReply(
  reportId: string,
  adminId: string,
  dto: ReplyReportDto,
): Promise<ReportReply> {
  if (!Types.ObjectId.isValid(reportId)) {
    throw new NotFoundException('Report not found');
  }

  const report = await this.reportRepo.findById(reportId);
  if (!report || report.isDeleted) throw new NotFoundException('Report not found');

  const savedReply = await this.replyRepo.create({
    reportId,
    adminId,
    message: dto.message,
  });

  if (report.status === ReportStatus.OPEN) {
    await this.reportRepo.update(reportId, { status: ReportStatus.IN_PROGRESS });
  }

  const body = dto.message.length > 100 ? dto.message.slice(0, 97) + '...' : dto.message;
  const userId = String(report.userId);
  const replyId = savedReply._id.toString();

  await this.notificationRepo.create({
    userId,
    type: NotificationType.REPORT_REPLY,
    triggerType: NotificationTriggerType.REPORT,
    title: 'Your report has been replied to',
    body,
    data: { reportId, replyId },
  });

  await this.sendPushNotification(userId, {
    title: 'Your report has been replied to',
    body,
    data: { reportId, replyId },
  });

  return savedReply;
}

  private async sendPushNotification(
    userId: string,
    payload: { title: string; body: string; data: Record<string, unknown> },
  ): Promise<void> {
    const user = await this.userRepo.findById(userId);
    if (!user) return;
    const expoPushToken = (user as unknown as { expoPushToken?: string }).expoPushToken;
    if (!expoPushToken) return;

    try {
      const axios = (await import('axios')).default;
      await axios.post(
        'https://exp.host/--/api/v2/push/send',
        { ...payload, to: expoPushToken },
        { headers: { 'Content-Type': 'application/json' }, timeout: 8_000 },
      );
    } catch {
      // Silently ignore.
    }
  }
}

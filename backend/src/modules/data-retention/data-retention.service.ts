import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { ClientSession, Model, Types } from "mongoose";
import { UserRole, WithdrawalStatus } from "../../shared/classes/enums";
import { User, UserDocument } from "../../shared/database/mongodb/schemas/user.schema";
import {
  DeletedUserHold,
  DeletedUserHoldDoc,
} from "../../shared/database/mongodb/schemas/deleted-user-hold.schema";
import {
  Question,
  QuestionDocument,
} from "../../shared/database/mongodb/schemas/question.schema";
import {
  FinalQuestion,
  FinalQuestionDocument,
} from "../../shared/database/mongodb/schemas/final-question.schema";
import {
  AgriEntity,
  AgriEntityDocument,
} from "../../shared/database/mongodb/schemas/agri-entity.schema";
import {
  UserPaymentDetail,
  UserPaymentDetailDocument,
} from "../../shared/database/mongodb/schemas/user-payment-detail.schema";
import {
  Notification,
  NotificationDocument,
} from "../../shared/database/mongodb/schemas/notification.schema";
import {
  Wallet,
  WalletDocument,
} from "../../shared/database/mongodb/schemas/wallet.schema";
import {
  Transaction,
  TransactionDocument,
} from "../../shared/database/mongodb/schemas/transaction.schema";
import {
  WithdrawalRequest,
  WithdrawalRequestDocument,
} from "../../shared/database/mongodb/schemas/withdrawal-request.schema";
import {
  Report,
  ReportDocument,
} from "../../shared/database/mongodb/schemas/report.schema";
import {
  ReportReply,
  ReportReplyDocument,
} from "../../shared/database/mongodb/schemas/report-reply.schema";
import {
  AuditLog,
  AuditLogDocument,
} from "../../shared/database/mongodb/schemas/audit-log.schema";
import {
  UserConsentLog,
  UserConsentLogDoc,
} from "../../shared/database/mongodb/schemas/user-consent-log.schema";
import { MongoTransactionService } from "../../shared/database/mongodb/mongo-transaction.service";
import { SessionService } from "../session/session.service";
import { StorageService } from "../storage/storage.service";
import { EmailService } from "../auth/email.service";
import { RedisService } from "../../shared/database/cache/redis.service";
import { buildAccountDeletedEmail } from "./templates/account-deleted-email.template";
import { getUserField, toUserDotUpdate } from "../../shared/utils/user-fields.util";
import { getQuestionField, toQuestionDotUpdate } from "../../shared/utils/question-fields.util";

const DAY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_RETENTION_DAYS = 180;

export interface DeletionEligibilityResponse {
  eligible: boolean;
  blockedReason: string | null;
  pendingWithdrawalsCount: number;
  walletBalance: number;
  questionsCount: number;
  agriEntitiesCount: number;
  retentionDays: number;
}

export interface AccountErasureResult {
  message: string;
  userId: string;
  referenceId: string;
  anonymizedAt: string;
  legalHoldExpiresAt: string;
  preservedKnowledge: {
    questionsDeidentified: number;
    finalQuestionsDeidentified: number;
    agriEntitiesDeidentified: number;
  };
  erased: {
    paymentDetailsScrubbed: number;
    notificationsDeleted: number;
    reportsSoftDeleted: number;
    audioFilesDeleted: number;
  };
}

export interface RetentionPurgeResult {
  dryRun: boolean;
  executedAt: string;
  retentionDays: number;
  auditLogRetentionDays: number;
  usersAnonymized: number;
  emptyWalletsPurged: number;
  consentLogsPurged: number;
  auditLogsPurged: number;
  reportsPurged: number;
  expiredHoldsPurged: number;
  audioFilesDeleted: number;
  durationMs: number;
}

export interface RetentionSummaryResponse {
  retentionDays: number;
  auditLogRetentionDays: number;
  deleteAudioOnErasure: boolean;
  activeLegalHolds: number;
  pendingLegacyPurgeCount: number;
  anonymizedUsersTotal: number;
  auditLogsEligibleForPurge: number;
  consentLogsEligibleForPurge: number;
  oldestAuditLogAt: string | null;
}

@Injectable()
export class DataRetentionService {
  private readonly logger = new Logger(DataRetentionService.name);

  constructor(
    @InjectModel("User") private readonly userModel: Model<UserDocument>,
    @InjectModel(DeletedUserHold.name)
    private readonly holdModel: Model<DeletedUserHoldDoc>,
    @InjectModel("Question")
    private readonly questionModel: Model<QuestionDocument>,
    @InjectModel("FinalQuestion")
    private readonly finalQuestionModel: Model<FinalQuestionDocument>,
    @InjectModel("AgriEntity")
    private readonly agriEntityModel: Model<AgriEntityDocument>,
    @InjectModel("UserPaymentDetail")
    private readonly paymentDetailModel: Model<UserPaymentDetailDocument>,
    @InjectModel("Notification")
    private readonly notificationModel: Model<NotificationDocument>,
    @InjectModel("Wallet") private readonly walletModel: Model<WalletDocument>,
    @InjectModel("Transaction")
    private readonly transactionModel: Model<TransactionDocument>,
    @InjectModel("WithdrawalRequest")
    private readonly withdrawalModel: Model<WithdrawalRequestDocument>,
    @InjectModel("Report") private readonly reportModel: Model<ReportDocument>,
    @InjectModel("ReportReply")
    private readonly reportReplyModel: Model<ReportReplyDocument>,
    @InjectModel("AuditLog")
    private readonly auditLogModel: Model<AuditLogDocument>,
    @InjectModel(UserConsentLog.name)
    private readonly consentLogModel: Model<UserConsentLogDoc>,
    private readonly mongoTransactionService: MongoTransactionService,
    @Optional() private readonly sessionService?: SessionService,
    @Optional() private readonly storageService?: StorageService,
    @Optional() private readonly emailService?: EmailService,
    @Optional() private readonly redisService?: RedisService,
  ) {}

  getRetentionDays(): number {
    const parsed = parseInt(process.env.DATA_RETENTION_DAYS ?? "", 10);
    return Number.isFinite(parsed) && parsed > 0
      ? parsed
      : DEFAULT_RETENTION_DAYS;
  }

  getAuditLogRetentionDays(): number {
    const parsed = parseInt(process.env.AUDIT_LOG_RETENTION_DAYS ?? "", 10);
    return Number.isFinite(parsed) && parsed > 0
      ? parsed
      : DEFAULT_RETENTION_DAYS;
  }

  shouldDeleteAudioOnErasure(): boolean {
    return (
      process.env.RETENTION_DELETE_AUDIO_ON_ERASURE?.trim().toLowerCase() ===
      "true"
    );
  }

  /** Collect non-empty audio URLs across a user's questions (nested or legacy flat). */
  private async collectUserAudioUrls(userId: string): Promise<string[]> {
    const questions = await this.questionModel
      .find(
        {
          userId,
          $or: [
            { "media.audioUrls": { $exists: true, $ne: null } },
            { audioUrls: { $exists: true, $ne: null } },
          ],
        },
        { "media.audioUrls": 1, audioUrls: 1 },
      )
      .lean();
    return questions
      .flatMap((q) => {
        const urls = getQuestionField(
          q as unknown as Record<string, unknown>,
          "audioUrls",
        );
        return Array.isArray(urls) ? urls : [];
      })
      .filter((u): u is string => typeof u === "string" && u.length > 0);
  }

  // ─── Self-Service Eligibility Check ─────────────────────────────────────────

  async checkDeletionEligibility(
    userId: string,
  ): Promise<DeletionEligibilityResponse> {
    if (!Types.ObjectId.isValid(userId)) {
      throw new NotFoundException("User not found");
    }
    const user = await this.userModel
      .findOne({ _id: new Types.ObjectId(userId), isDeleted: { $ne: true } })
      .lean();
    if (!user) {
      throw new NotFoundException("User not found");
    }
    if (user.role !== UserRole.USER) {
      throw new ForbiddenException(
        "Staff accounts cannot be self-deleted. Please contact a Super Admin.",
      );
    }

    const [pendingWithdrawalsCount, wallet, questionsCount, agriEntitiesCount] =
      await Promise.all([
        this.withdrawalModel.countDocuments({
          userId,
          status: {
            $in: [WithdrawalStatus.PENDING, WithdrawalStatus.PROCESSING],
          },
          isDeleted: { $ne: true },
        }),
        this.walletModel.findOne({ userId, isDeleted: { $ne: true } }).lean(),
        this.questionModel.countDocuments({ userId, isDeleted: { $ne: true } }),
        this.agriEntityModel.countDocuments({
          userId,
          isDeleted: { $ne: true },
        }),
      ]);

    const eligible = pendingWithdrawalsCount === 0;
    const blockedReason = eligible
      ? null
      : "You have a pending or processing withdrawal request. Please wait until it settles before deleting your account.";

    return {
      eligible,
      blockedReason,
      pendingWithdrawalsCount,
      walletBalance: wallet?.balance ?? 0,
      questionsCount,
      agriEntitiesCount,
      retentionDays: this.getRetentionDays(),
    };
  }

  // ─── Unified Immediate DPDP Anonymisation Pipeline ──────────────────────────

  /**
   * Permanently anonymises a user's PII across live collections, isolates a
   * minimal 180-day IT Rules 2021 cancellation hold (TTL auto-purged), and
   * preserves non-personal agricultural knowledge (questions, crop/pest/weed/
   * disease records, and de-linked audio) stripped of user identity and exact GPS.
   *
   * Used by both user self-deletion (`POST /users/me/delete-account`) and
   * Super Admin deletion (`POST /admin/delete-user/:id`).
   */
  async eraseUserAccount(
    userId: string,
    opts: {
      deletedBy: "user" | "admin";
      actorId?: string | null;
      reason?: string | null;
    },
  ): Promise<AccountErasureResult> {
    if (!Types.ObjectId.isValid(userId)) {
      throw new NotFoundException("User not found");
    }

    const userObjectId = new Types.ObjectId(userId);
    const existing = await this.userModel.findById(userObjectId).lean();
    if (!existing || existing.anonymizedAt) {
      throw new NotFoundException("User not found");
    }
    if (existing.role === UserRole.SUPER_ADMIN) {
      throw new ForbiddenException("A super admin cannot be deleted");
    }
    if (opts.deletedBy === "user" && existing.role !== UserRole.USER) {
      throw new ForbiddenException(
        "Staff accounts cannot be self-deleted. Please contact a Super Admin.",
      );
    }

    const now = new Date();
    const retentionDays = this.getRetentionDays();
    const legalHoldExpiresAt = new Date(now.getTime() + retentionDays * DAY_MS);

    // Capture contact info before PII is scrubbed so we can send confirmation email & clear cache.
    const priorEmail = existing.email?.trim() || null;
    const priorName = existing.name?.trim() || null;
    const priorUsername = existing.username?.trim() || null;

    // Collect audio URLs beforehand only if GCS audio erasure is enabled via env flag.
    const audioUrlsToDelete = this.shouldDeleteAudioOnErasure()
      ? await this.collectUserAudioUrls(userId)
      : [];

    let holdId = "";
    let counts = {
      questionsDeidentified: 0,
      finalQuestionsDeidentified: 0,
      agriEntitiesDeidentified: 0,
      paymentDetailsScrubbed: 0,
      notificationsDeleted: 0,
      reportsSoftDeleted: 0,
    };

    await this.mongoTransactionService.runInTransaction(async (session) => {
      // Check open withdrawals inside the transaction so concurrent payout requests cannot race.
      const openWithdrawal = await this.withdrawalModel
        .findOne({
          userId,
          status: {
            $in: [WithdrawalStatus.PENDING, WithdrawalStatus.PROCESSING],
          },
          isDeleted: { $ne: true },
        })
        .session(session)
        .lean();

      if (openWithdrawal) {
        throw new BadRequestException(
          "Account has pending or processing withdrawals. Please settle them before deleting.",
        );
      }

      // 1. Write minimal 180-day IT Rules 2021 cancellation hold (TTL auto-purges on Day 180).
      const [holdDoc] = await this.holdModel.create(
        [
          {
            originalUserId: userId,
            mobileNumber: existing.mobileNumber ?? null,
            email: priorEmail,
            name: existing.name ?? "",
            role: existing.role,
            deletedBy: opts.deletedBy,
            actorId: opts.actorId ?? userId,
            reason: opts.reason?.trim() || null,
            deletedAt: now,
            expiresAt: legalHoldExpiresAt,
          },
        ],
        { session },
      );
      holdId = String(holdDoc._id);

      // 2. Scrub PII on live collections while preserving non-personal agricultural knowledge.
      counts = await this.anonymizeUserRecordsInSession(
        userObjectId,
        userId,
        existing,
        {
          now,
          legalHoldExpiresAt,
          deletedBy: opts.deletedBy,
          reason: opts.reason?.trim() || null,
          clearAudioUrls: this.shouldDeleteAudioOnErasure(),
        },
        session,
      );
    });

    // 3. Best-effort post-transaction cleanup (sessions, Redis cache, optional GCS audio, email).
    await this.runPostErasureSideEffects({
      userId,
      priorUsername,
      priorEmail,
      priorName,
      referenceId: holdId,
      deletedAt: now,
      legalHoldExpiresAt,
      deletedBy: opts.deletedBy,
      audioUrlsToDelete,
    });

    return {
      message: "Account permanently deleted and anonymised.",
      userId,
      referenceId: holdId,
      anonymizedAt: now.toISOString(),
      legalHoldExpiresAt: legalHoldExpiresAt.toISOString(),
      preservedKnowledge: {
        questionsDeidentified: counts.questionsDeidentified,
        finalQuestionsDeidentified: counts.finalQuestionsDeidentified,
        agriEntitiesDeidentified: counts.agriEntitiesDeidentified,
      },
      erased: {
        paymentDetailsScrubbed: counts.paymentDetailsScrubbed,
        notificationsDeleted: counts.notificationsDeleted,
        reportsSoftDeleted: counts.reportsSoftDeleted,
        audioFilesDeleted: audioUrlsToDelete.length,
      },
    };
  }

  /**
   * Core transactional anonymisation shared by immediate erasure AND the 180-day
   * legacy soft-deleted user purge job.
   */
  private async anonymizeUserRecordsInSession(
    userObjectId: Types.ObjectId,
    userId: string,
    existing: Partial<User>,
    opts: {
      now: Date;
      legalHoldExpiresAt: Date;
      deletedBy: "user" | "admin";
      reason: string | null;
      clearAudioUrls: boolean;
    },
    session: ClientSession,
  ): Promise<{
    questionsDeidentified: number;
    finalQuestionsDeidentified: number;
    agriEntitiesDeidentified: number;
    paymentDetailsScrubbed: number;
    notificationsDeleted: number;
    reportsSoftDeleted: number;
  }> {
    // A. Tombstone the `users` document in-place (preserves _id for referential integrity).
    const currentTokenVersion =
      (getUserField(existing, "tokenVersion") as number | undefined) ?? 0;
    await this.userModel.updateOne(
      { _id: userObjectId },
      {
        $set: {
          name: "Deleted User",
          mobileNumber: null,
          username: null,
          email: null,
          profileData: null,
          ...toUserDotUpdate({
            emailOtpHash: null,
            emailOtpExpiresAt: null,
            emailOtpTarget: null,
            emailOtpPurpose: null,
            emailVerifiedAt: null,
            emailOtpAttempts: 0,
            otpHash: null,
            otpExpiresAt: null,
            otpAttempts: 0,
            age: null,
            gender: null,
            block: null,
            village: null,
            kvk: null,
            farmSize: null,
            courseName: null,
            collegeName: null,
            universityName: null,
            organisationType: null,
            organizationName: null,
            organizationRole: null,
            organizationState: null,
            organizationDistrict: null,
            organizationBlock: null,
            organizationVillage: null,
            numberOfFarmers: null,
            expoPushToken: null,
            razorpayContactId: null,
            consentGiven: false,
            tokenVersion: currentTokenVersion + 1,
          }),
          isDeleted: true,
          deletedAt: existing.deletedAt ?? opts.now,
          deletionRequestedBy: existing.deletionRequestedBy ?? opts.deletedBy,
          deletionReason: existing.deletionReason ?? opts.reason,
          anonymizedAt: opts.now,
          purgeScheduledAt: opts.legalHoldExpiresAt,
        },
      },
      { session },
    );

    // B. Scrub high-sensitivity bank/UPI credentials on `user_payment_details`.
    const paymentRes = await this.paymentDetailModel.updateMany(
      { userId },
      {
        $set: {
          upiId: null,
          accountNumberLast4: null,
          ifsc: null,
          ifscEncrypted: null,
          accountHolderName: null,
          accountHolderNameEncrypted: null,
          bankName: null,
          accountNumberEncrypted: null,
          razorpayFundAccountId: null,
          razorpayPaymentLinkUrl: null,
          isDeleted: true,
          deletedAt: opts.now,
        },
      },
      { session },
    );

    // C. Hard-delete personal in-app notifications.
    const notifRes = await this.notificationModel.deleteMany(
      { userId },
      { session },
    );

    // D. De-identify `questions` — KEEP agricultural text, crop/season/state/district,
    //    embeddings, and (by default) de-linked audio for AI training; strip deviceInfo & exact GPS.
    const questionSet = toQuestionDotUpdate({
      deviceInfo: null,
      block: null,
      ...(opts.clearAudioUrls ? { audioUrls: [] } : {}),
    });
    const qRes = await this.questionModel.updateMany(
      { userId },
      {
        $set: questionSet,
        $unset: {
          "location.captured.latitude": "",
          "location.captured.longitude": "",
          "location.captured.village": "",
          "location.captured.block": "",
        },
      },
      { session },
    );

    // E. De-identify `final_questions` snapshots (strip deviceInfo & block, keep knowledge active).
    const fqRes = await this.finalQuestionModel.updateMany(
      { userId: userObjectId },
      {
        $set: {
          deviceInfo: null,
          block: null,
          ...(opts.clearAudioUrls ? { audioUrls: [] } : {}),
        },
      },
      { session },
    );

    // F. De-identify `agri_entities` — KEEP crop/weed/pest/disease taxonomy & plant photos;
    //    strip precise GPS (lat/lng/village/block) while retaining state/district.
    const aeRes = await this.agriEntityModel.updateMany(
      { userId },
      {
        $unset: {
          "submissionLocation.latitude": "",
          "submissionLocation.longitude": "",
          "submissionLocation.village": "",
          "submissionLocation.block": "",
        },
      },
      { session },
    );

    // G. Soft-delete personal support reports (hard-purged after 180 days).
    const reportRes = await this.reportModel.updateMany(
      { userId, isDeleted: { $ne: true } },
      { $set: { isDeleted: true, deletedAt: opts.now } },
      { session },
    );

    // H. Schedule deleted user's `user_consent_logs` for TTL hard-deletion on Day 180.
    //    Active users keep `expiresAt: null`, which MongoDB's TTL index ignores.
    await this.consentLogModel.updateMany(
      { userId, expiresAt: null },
      { $set: { expiresAt: opts.legalHoldExpiresAt } },
      { session },
    );

    return {
      questionsDeidentified: qRes.modifiedCount ?? 0,
      finalQuestionsDeidentified: fqRes.modifiedCount ?? 0,
      agriEntitiesDeidentified: aeRes.modifiedCount ?? 0,
      paymentDetailsScrubbed: paymentRes.modifiedCount ?? 0,
      notificationsDeleted: notifRes.deletedCount ?? 0,
      reportsSoftDeleted: reportRes.modifiedCount ?? 0,
    };
  }

  private async runPostErasureSideEffects(params: {
    userId: string;
    priorUsername: string | null;
    priorEmail: string | null;
    priorName: string | null;
    referenceId: string;
    deletedAt: Date;
    legalHoldExpiresAt: Date;
    deletedBy: "user" | "admin";
    audioUrlsToDelete: string[];
  }): Promise<void> {
    // 1. Revoke all active sessions immediately.
    if (this.sessionService) {
      try {
        await this.sessionService.revokeUser(params.userId);
      } catch (err) {
        this.logger.warn(
          `Failed to revoke session after erasing user ${params.userId}: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }

    // 2. Release cached username so it is immediately available again.
    if (params.priorUsername && this.redisService) {
      try {
        await this.redisService.del(
          `username:${params.priorUsername.toLowerCase()}`,
        );
      } catch {
        // Non-fatal
      }
    }

    // 3. Delete GCS audio objects only when RETENTION_DELETE_AUDIO_ON_ERASURE=true.
    if (params.audioUrlsToDelete.length > 0 && this.storageService) {
      await Promise.allSettled(
        params.audioUrlsToDelete.map((uri) =>
          this.storageService!.delete(uri).catch((err) => {
            this.logger.warn(
              `Failed to delete GCS audio ${uri} during erasure: ${err instanceof Error ? err.message : String(err)}`,
            );
          }),
        ),
      );
    }

    // 4. Send DPDP deletion confirmation email if user had a linked email.
    if (params.priorEmail && this.emailService) {
      try {
        const { subject, text, html } = buildAccountDeletedEmail({
          recipientName: params.priorName,
          referenceId: params.referenceId,
          deletedAt: params.deletedAt,
          legalHoldExpiresAt: params.legalHoldExpiresAt,
          deletedBy: params.deletedBy,
        });
        await this.emailService.sendSyncEmailToUser(
          params.priorEmail,
          subject,
          text,
          html,
        );
      } catch (err) {
        this.logger.warn(
          `Failed to send account deletion confirmation email to ${params.priorEmail}: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }
  }

  // ─── 180-Day Automated Retention & Purge Job ────────────────────────────────

  /**
   * Enforces AnnaDatha's 180-day statutory retention schedule across MongoDB:
   *  1. Anonymises any legacy soft-deleted users older than 180 days.
   *  2. Hard-deletes empty zero-activity wallets of anonymised users > 180 days.
   *  3. Purges expired deleted-user `user_consent_logs` (belt-and-suspenders alongside TTL index; active users have `expiresAt: null`).
   *  4. Purges `audit_logs` > 180 days (CERT-In rolling 180-day window).
   *  5. Hard-deletes soft-deleted `reports` (+ `report_replies`) > 180 days.
   *  6. Purges any expired `deleted_user_holds` (belt-and-suspenders alongside TTL index).
   */
  async runRetentionPurge(options?: {
    dryRun?: boolean;
  }): Promise<RetentionPurgeResult> {
    const startMs = Date.now();
    const dryRun = !!options?.dryRun;
    const now = new Date();
    const retentionDays = this.getRetentionDays();
    const auditLogRetentionDays = this.getAuditLogRetentionDays();
    const retentionCutoff = new Date(now.getTime() - retentionDays * DAY_MS);
    const auditCutoff = new Date(now.getTime() - auditLogRetentionDays * DAY_MS);

    // 1. Legacy soft-deleted users older than 180 days not yet anonymised
    const legacyUsersFilter = {
      isDeleted: true,
      anonymizedAt: null,
      $or: [
        { deletedAt: { $lte: retentionCutoff } },
        { deletedAt: null, updatedAt: { $lte: retentionCutoff } },
      ],
    };
    const legacyUsers = await this.userModel
      .find(legacyUsersFilter)
      .limit(200)
      .lean();

    let usersAnonymized = 0;
    let audioFilesDeleted = 0;

    if (dryRun) {
      usersAnonymized = await this.userModel.countDocuments(legacyUsersFilter);
    } else {
      for (const u of legacyUsers) {
        const uid = String(u._id);
        const audioUrlsToDelete = this.shouldDeleteAudioOnErasure()
          ? await this.collectUserAudioUrls(uid)
          : [];

        try {
          await this.mongoTransactionService.runInTransaction(async (session) => {
            await this.anonymizeUserRecordsInSession(
              u._id,
              uid,
              u,
              {
                now,
                legalHoldExpiresAt: now, // Already past 180 days
                deletedBy: u.deletionRequestedBy ?? "admin",
                reason: u.deletionReason ?? "180-day automated retention purge",
                clearAudioUrls: this.shouldDeleteAudioOnErasure(),
              },
              session,
            );
          });

          if (this.sessionService) {
            await this.sessionService.revokeUser(uid).catch(() => undefined);
          }
          if (audioUrlsToDelete.length > 0 && this.storageService) {
            await Promise.allSettled(
              audioUrlsToDelete.map((uri) => this.storageService!.delete(uri)),
            );
            audioFilesDeleted += audioUrlsToDelete.length;
          }
          usersAnonymized += 1;
        } catch (err) {
          this.logger.error(
            `Failed to anonymise legacy soft-deleted user ${uid}`,
            err instanceof Error ? err.stack : String(err),
          );
        }
      }
    }

    // 2. Empty zero-activity wallets belonging to anonymised users older than 180 days
    const oldAnonymizedUsers = await this.userModel
      .find(
        { isDeleted: true, deletedAt: { $lte: retentionCutoff } },
        { _id: 1 },
      )
      .lean();
    const oldUserIds = oldAnonymizedUsers.map((u) => String(u._id));
    let emptyWalletsPurged = 0;

    if (oldUserIds.length > 0) {
      const candidateWallets = await this.walletModel
        .find({ userId: { $in: oldUserIds }, balance: 0 }, { _id: 1, userId: 1 })
        .lean();

      const deletableWalletIds: Types.ObjectId[] = [];
      for (const w of candidateWallets) {
        const wid = String(w._id);
        const [txCount, wdCount] = await Promise.all([
          this.transactionModel.countDocuments({ walletId: wid }),
          this.withdrawalModel.countDocuments({ walletId: wid }),
        ]);
        if (txCount === 0 && wdCount === 0) {
          deletableWalletIds.push(w._id);
        }
      }

      if (dryRun) {
        emptyWalletsPurged = deletableWalletIds.length;
      } else if (deletableWalletIds.length > 0) {
        const res = await this.walletModel.deleteMany({
          _id: { $in: deletableWalletIds },
        });
        emptyWalletsPurged = res.deletedCount ?? 0;
      }
    }

    // 3. Expired deleted-user consent logs (belt-and-suspenders alongside TTL index;
    //    `$lte: Date` only matches actual Date values, never active users' `null` / missing fields).
    const expiredConsentsFilter = { expiresAt: { $lte: now } };
    let consentLogsPurged = 0;
    if (dryRun) {
      consentLogsPurged =
        await this.consentLogModel.countDocuments(expiredConsentsFilter);
    } else {
      const res = await this.consentLogModel.deleteMany(expiredConsentsFilter);
      consentLogsPurged = res.deletedCount ?? 0;
    }

    // 4. CERT-In rolling 180-day purge on audit_logs
    const auditPurgeFilter = { createdAt: { $lte: auditCutoff } };
    let auditLogsPurged = 0;
    if (dryRun) {
      auditLogsPurged =
        await this.auditLogModel.countDocuments(auditPurgeFilter);
    } else {
      const res = await this.auditLogModel.deleteMany(auditPurgeFilter);
      auditLogsPurged = res.deletedCount ?? 0;
    }

    // 5. Hard-delete soft-deleted reports (+ replies) older than 180 days
    const oldReportsFilter = {
      isDeleted: true,
      deletedAt: { $lte: retentionCutoff },
    };
    let reportsPurged = 0;
    if (dryRun) {
      reportsPurged = await this.reportModel.countDocuments(oldReportsFilter);
    } else {
      const oldReports = await this.reportModel
        .find(oldReportsFilter, { _id: 1 })
        .lean();
      if (oldReports.length > 0) {
        const reportIds = oldReports.map((r) => String(r._id));
        await this.reportReplyModel.deleteMany({
          reportId: { $in: reportIds },
        });
        const res = await this.reportModel.deleteMany({
          _id: { $in: oldReports.map((r) => r._id) },
        });
        reportsPurged = res.deletedCount ?? 0;
      }
    }

    // 6. Expired IT Rules legal holds (belt-and-suspenders alongside MongoDB TTL index)
    const expiredHoldsFilter = { expiresAt: { $lte: now } };
    let expiredHoldsPurged = 0;
    if (dryRun) {
      expiredHoldsPurged =
        await this.holdModel.countDocuments(expiredHoldsFilter);
    } else {
      const res = await this.holdModel.deleteMany(expiredHoldsFilter);
      expiredHoldsPurged = res.deletedCount ?? 0;
    }

    const result: RetentionPurgeResult = {
      dryRun,
      executedAt: now.toISOString(),
      retentionDays,
      auditLogRetentionDays,
      usersAnonymized,
      emptyWalletsPurged,
      consentLogsPurged,
      auditLogsPurged,
      reportsPurged,
      expiredHoldsPurged,
      audioFilesDeleted,
      durationMs: Date.now() - startMs,
    };

    this.logger.log(
      `Data retention purge (${dryRun ? "DRY RUN" : "LIVE"}) completed in ${result.durationMs}ms: ${JSON.stringify(result)}`,
    );

    return result;
  }

  // ─── Super Admin Visibility Summary ─────────────────────────────────────────

  async getRetentionSummary(): Promise<RetentionSummaryResponse> {
    const now = new Date();
    const retentionDays = this.getRetentionDays();
    const auditLogRetentionDays = this.getAuditLogRetentionDays();
    const retentionCutoff = new Date(now.getTime() - retentionDays * DAY_MS);
    const auditCutoff = new Date(now.getTime() - auditLogRetentionDays * DAY_MS);

    const [
      activeLegalHolds,
      pendingLegacyPurgeCount,
      anonymizedUsersTotal,
      auditLogsEligibleForPurge,
      consentLogsEligibleForPurge,
      oldestAudit,
    ] = await Promise.all([
      this.holdModel.countDocuments({ expiresAt: { $gt: now } }),
      this.userModel.countDocuments({
        isDeleted: true,
        anonymizedAt: null,
        $or: [
          { deletedAt: { $lte: retentionCutoff } },
          { deletedAt: null, updatedAt: { $lte: retentionCutoff } },
        ],
      }),
      this.userModel.countDocuments({ anonymizedAt: { $ne: null } }),
      this.auditLogModel.countDocuments({ createdAt: { $lte: auditCutoff } }),
      this.consentLogModel.countDocuments({ expiresAt: { $lte: now } }),
      this.auditLogModel
        .findOne({}, { createdAt: 1 })
        .sort({ createdAt: 1 })
        .lean(),
    ]);

    return {
      retentionDays,
      auditLogRetentionDays,
      deleteAudioOnErasure: this.shouldDeleteAudioOnErasure(),
      activeLegalHolds,
      pendingLegacyPurgeCount,
      anonymizedUsersTotal,
      auditLogsEligibleForPurge,
      consentLogsEligibleForPurge,
      oldestAuditLogAt: oldestAudit?.createdAt
        ? new Date(oldestAudit.createdAt).toISOString()
        : null,
    };
  }
}

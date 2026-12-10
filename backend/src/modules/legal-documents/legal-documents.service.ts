import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
  Optional,
} from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";
import {
  LegalDocumentStatus,
  LegalDocumentType,
  UserRole,
  VerificationStatus,
} from "../../shared/classes/enums";
import { EmailService } from "../auth/email.service";
import { buildLegalPolicyUpdatedEmail } from "./templates/legal-policy-updated-email.template";
import {
  LegalDocument,
  LegalDocumentDoc,
  LegalDocumentSection,
} from "../../shared/database/mongodb/schemas/legal-document.schema";
import {
  UserConsentLog,
  UserConsentLogDoc,
} from "../../shared/database/mongodb/schemas/user-consent-log.schema";
import { MongoTransactionService } from "../../shared/database/mongodb/mongo-transaction.service";
import {
  IUserRepository,
  REPOSITORY_TOKENS,
} from "../../shared/database/repositories";
import {
  CreateLegalDocumentDto,
  LegalSectionDto,
  ListLegalDocumentsQueryDto,
  PublishLegalDocumentDto,
  UpdateLegalDocumentDto,
} from "./dto";
import {
  DEFAULT_PRIVACY_EFFECTIVE_DATE,
  DEFAULT_PRIVACY_SECTIONS,
  DEFAULT_PRIVACY_TITLE,
  DEFAULT_TERMS_EFFECTIVE_DATE,
  DEFAULT_TERMS_SECTIONS,
  DEFAULT_TERMS_TITLE,
} from "./default-legal-documents";

export interface SerializedLegalDocument {
  id: string;
  type: LegalDocumentType;
  version: string;
  title: string;
  effectiveDate: string;
  summaryOfChanges: string | null;
  sections: LegalDocumentSection[];
  status: LegalDocumentStatus;
  requiresReconsent: boolean;
  publishedAt: string | null;
  publishedBy: string | null;
  createdBy: string | null;
  updatedBy: string | null;
  createdAt: string;
  updatedAt: string;
  acceptedUsersCount?: number;
  emailNotification?: {
    triggered: boolean;
    recipientCount: number;
  };
}

export interface ConsentStatusResponse {
  needsReconsent: boolean;
  pendingDocuments: SerializedLegalDocument[];
  acceptedTermsVersion: string | null;
  acceptedPrivacyVersion: string | null;
  activeTermsVersion: string | null;
  activePrivacyVersion: string | null;
}

export interface ConsentMeta {
  ipAddress?: string | null;
  userAgent?: string | null;
}

@Injectable()
export class LegalDocumentsService implements OnModuleInit {
  private readonly logger = new Logger(LegalDocumentsService.name);

  constructor(
    @InjectModel(LegalDocument.name)
    private readonly legalDocModel: Model<LegalDocumentDoc>,
    @InjectModel(UserConsentLog.name)
    private readonly consentLogModel: Model<UserConsentLogDoc>,
    @Inject(REPOSITORY_TOKENS.User)
    private readonly userRepo: IUserRepository,
    private readonly mongoTransactionService: MongoTransactionService,
    @Optional() private readonly emailService?: EmailService,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.seedDefaultsIfEmpty();
  }

  /**
   * Seeds initial published v1.0 Terms of Service and Privacy Policy documents
   * when none exist yet, so existing deployments immediately serve live DB content
   * without triggering unnecessary re-consent on initial rollout.
   */
  private async seedDefaultsIfEmpty(): Promise<void> {
    const seeds = [
      {
        type: LegalDocumentType.TERMS,
        version: "1.0",
        title: DEFAULT_TERMS_TITLE,
        effectiveDate: DEFAULT_TERMS_EFFECTIVE_DATE,
        sections: DEFAULT_TERMS_SECTIONS,
      },
      {
        type: LegalDocumentType.PRIVACY,
        version: "1.0",
        title: DEFAULT_PRIVACY_TITLE,
        effectiveDate: DEFAULT_PRIVACY_EFFECTIVE_DATE,
        sections: DEFAULT_PRIVACY_SECTIONS,
      },
    ];

    for (const seed of seeds) {
      try {
        const existing = await this.legalDocModel
          .findOne({ type: seed.type, isDeleted: false })
          .lean();
        if (existing) continue;

        await this.legalDocModel.create({
          ...seed,
          summaryOfChanges: "Initial published version",
          status: LegalDocumentStatus.PUBLISHED,
          requiresReconsent: false,
          publishedAt: new Date(),
          publishedBy: "system",
          createdBy: "system",
          updatedBy: "system",
          isDeleted: false,
          deletedAt: null,
        });
        this.logger.log(`Seeded default ${seed.type} document v${seed.version}`);
      } catch (err: unknown) {
        const code = (err as { code?: number })?.code;
        // 11000 = duplicate key from concurrent startup across instances; safe to ignore.
        if (code !== 11000) {
          this.logger.warn(
            `Could not seed default ${seed.type} document: ${err instanceof Error ? err.message : String(err)}`,
          );
        }
      }
    }
  }

  private normalizeSections(sections: LegalSectionDto[]): LegalDocumentSection[] {
    return sections
      .map((s, idx) => ({
        id: (s.id && s.id.trim()) || String(idx + 1),
        title: s.title.trim(),
        body: s.body.trim(),
        order: s.order ?? idx + 1,
      }))
      .sort((a, b) => a.order - b.order)
      .map((s, idx) => ({
        ...s,
        id: String(idx + 1),
        order: idx + 1,
      }));
  }

  private serialize(
    doc: LegalDocument | (LegalDocument & { _id: Types.ObjectId }),
    acceptedUsersCount?: number,
  ): SerializedLegalDocument {
    return {
      id: String(doc._id),
      type: doc.type,
      version: doc.version,
      title: doc.title,
      effectiveDate:
        doc.effectiveDate instanceof Date
          ? doc.effectiveDate.toISOString()
          : String(doc.effectiveDate),
      summaryOfChanges: doc.summaryOfChanges ?? null,
      sections: [...(doc.sections ?? [])]
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
        .map((s, idx) => ({
          id: s.id || String(idx + 1),
          title: s.title,
          body: s.body,
          order: s.order ?? idx + 1,
        })),
      status: doc.status,
      requiresReconsent: !!doc.requiresReconsent,
      publishedAt: doc.publishedAt
        ? new Date(doc.publishedAt).toISOString()
        : null,
      publishedBy: doc.publishedBy ?? null,
      createdBy: doc.createdBy ?? null,
      updatedBy: doc.updatedBy ?? null,
      createdAt: doc.createdAt
        ? new Date(doc.createdAt).toISOString()
        : new Date().toISOString(),
      updatedAt: doc.updatedAt
        ? new Date(doc.updatedAt).toISOString()
        : new Date().toISOString(),
      ...(acceptedUsersCount !== undefined && { acceptedUsersCount }),
    };
  }

  private assertValidObjectId(id: string): Types.ObjectId {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException("Legal document not found");
    }
    return new Types.ObjectId(id);
  }

  // ─── Public / User-Facing ──────────────────────────────────────────────────

  async getActive(): Promise<{
    terms: SerializedLegalDocument | null;
    privacy: SerializedLegalDocument | null;
  }> {
    const docs = await this.legalDocModel
      .find({
        status: LegalDocumentStatus.PUBLISHED,
        isDeleted: false,
      })
      .lean();

    const termsDoc = docs.find((d) => d.type === LegalDocumentType.TERMS);
    const privacyDoc = docs.find((d) => d.type === LegalDocumentType.PRIVACY);

    return {
      terms: termsDoc ? this.serialize(termsDoc as LegalDocument) : null,
      privacy: privacyDoc ? this.serialize(privacyDoc as LegalDocument) : null,
    };
  }

  async getActiveByType(
    type: LegalDocumentType,
  ): Promise<SerializedLegalDocument> {
    const doc = await this.legalDocModel
      .findOne({
        type,
        status: LegalDocumentStatus.PUBLISHED,
        isDeleted: false,
      })
      .lean();

    if (!doc) {
      throw new NotFoundException(
        `No active published ${type} document found`,
      );
    }
    return this.serialize(doc as LegalDocument);
  }

  async getConsentStatus(userId: string): Promise<ConsentStatusResponse> {
    const [user, active] = await Promise.all([
      this.userRepo.findOne({ where: { _id: userId } }),
      this.getActive(),
    ]);

    if (!user) {
      throw new NotFoundException("User not found");
    }

    const pendingDocuments: SerializedLegalDocument[] = [];

    if (active.terms && active.terms.requiresReconsent) {
      const hasAccepted =
        user.acceptedTermsDocId === active.terms.id ||
        user.acceptedTermsVersion === active.terms.version;
      if (!hasAccepted) {
        pendingDocuments.push(active.terms);
      }
    }

    if (active.privacy && active.privacy.requiresReconsent) {
      const hasAccepted =
        user.acceptedPrivacyDocId === active.privacy.id ||
        user.acceptedPrivacyVersion === active.privacy.version;
      if (!hasAccepted) {
        pendingDocuments.push(active.privacy);
      }
    }

    // Anti-deadlock safeguard: if ConsentGuard is blocking this user because
    // consentGiven is false, surface active published policies so they can accept.
    if (user.consentGiven !== true && pendingDocuments.length === 0) {
      if (active.terms) pendingDocuments.push(active.terms);
      if (active.privacy) pendingDocuments.push(active.privacy);
    }

    return {
      needsReconsent: pendingDocuments.length > 0 || user.consentGiven !== true,
      pendingDocuments,
      acceptedTermsVersion: user.acceptedTermsVersion ?? null,
      acceptedPrivacyVersion: user.acceptedPrivacyVersion ?? null,
      activeTermsVersion: active.terms?.version ?? null,
      activePrivacyVersion: active.privacy?.version ?? null,
    };
  }

  async acceptDocuments(
    userId: string,
    types: LegalDocumentType[],
    meta?: ConsentMeta,
  ): Promise<{
    accepted: Array<{ type: LegalDocumentType; version: string; documentId: string }>;
    consentStatus: ConsentStatusResponse;
  }> {
    const user = await this.userRepo.findOne({ where: { _id: userId } });
    if (!user) {
      throw new NotFoundException("User not found");
    }

    const uniqueTypes = Array.from(new Set(types));
    const active = await this.getActive();
    const now = new Date();
    const userUpdate: Record<string, unknown> = {
      consentTimestamp: now,
    };
    const logsToInsert: Array<Partial<UserConsentLog>> = [];
    const accepted: Array<{
      type: LegalDocumentType;
      version: string;
      documentId: string;
    }> = [];

    let nextTermsVersion = user.acceptedTermsVersion ?? null;
    let nextTermsDocId = user.acceptedTermsDocId ?? null;
    let nextPrivacyVersion = user.acceptedPrivacyVersion ?? null;
    let nextPrivacyDocId = user.acceptedPrivacyDocId ?? null;

    for (const type of uniqueTypes) {
      const doc = type === LegalDocumentType.TERMS ? active.terms : active.privacy;
      if (!doc) continue;

      if (type === LegalDocumentType.TERMS) {
        userUpdate.acceptedTermsVersion = doc.version;
        userUpdate.acceptedTermsDocId = doc.id;
        userUpdate.acceptedTermsAt = now;
        nextTermsVersion = doc.version;
        nextTermsDocId = doc.id;
      } else {
        userUpdate.acceptedPrivacyVersion = doc.version;
        userUpdate.acceptedPrivacyDocId = doc.id;
        userUpdate.acceptedPrivacyAt = now;
        nextPrivacyVersion = doc.version;
        nextPrivacyDocId = doc.id;
      }

      logsToInsert.push({
        userId: String(user._id),
        documentType: type,
        documentId: doc.id,
        version: doc.version,
        action: "accepted",
        ipAddress: meta?.ipAddress ?? null,
        userAgent: meta?.userAgent ?? null,
        timestamp: now,
      });

      accepted.push({
        type,
        version: doc.version,
        documentId: doc.id,
      });
    }

    const termsSatisfied =
      !active.terms?.requiresReconsent ||
      nextTermsDocId === active.terms.id ||
      nextTermsVersion === active.terms.version;
    const privacySatisfied =
      !active.privacy?.requiresReconsent ||
      nextPrivacyDocId === active.privacy.id ||
      nextPrivacyVersion === active.privacy.version;

    // Only mark consentGiven = true once all required live policies have been accepted.
    if (termsSatisfied && privacySatisfied) {
      userUpdate.consentGiven = true;
    }

    await this.userRepo.update(user._id, userUpdate);
    if (logsToInsert.length > 0) {
      await this.consentLogModel.insertMany(logsToInsert);
    }

    const consentStatus = await this.getConsentStatus(userId);
    return { accepted, consentStatus };
  }

  /**
   * Called during new-user registration so every newly registered user is stamped
   * with the exact active Terms & Privacy versions they agreed to.
   */
  async recordInitialRegistrationConsent(
    userId: string,
    meta?: ConsentMeta,
  ): Promise<void> {
    try {
      await this.acceptDocuments(
        userId,
        [LegalDocumentType.TERMS, LegalDocumentType.PRIVACY],
        meta,
      );
    } catch (err) {
      this.logger.warn(
        `Failed to stamp initial legal consent versions for user ${userId}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  // ─── Super Admin CRUD + Publish ────────────────────────────────────────────

  async list(
    query: ListLegalDocumentsQueryDto,
  ): Promise<{ items: SerializedLegalDocument[]; total: number }> {
    const filter: Record<string, unknown> = { isDeleted: false };
    if (query.type) filter.type = query.type;
    if (query.status) filter.status = query.status;

    const docs = await this.legalDocModel
      .find(filter)
      .sort({ createdAt: -1 })
      .lean();

    const docIds = docs.map((d) => String(d._id));
    const countsRaw = docIds.length
      ? await this.consentLogModel.aggregate<{ _id: string; count: number }>([
          { $match: { documentId: { $in: docIds }, action: "accepted" } },
          { $group: { _id: { docId: "$documentId", userId: "$userId" } } },
          { $group: { _id: "$_id.docId", count: { $sum: 1 } } },
        ])
      : [];
    const countMap = new Map(countsRaw.map((c) => [c._id, c.count]));

    // Surface published first, then drafts, then archived (newest first within each status).
    const rank: Record<LegalDocumentStatus, number> = {
      [LegalDocumentStatus.PUBLISHED]: 0,
      [LegalDocumentStatus.DRAFT]: 1,
      [LegalDocumentStatus.ARCHIVED]: 2,
    };

    const items = docs
      .sort((a, b) => {
        const diff = rank[a.status] - rank[b.status];
        if (diff !== 0) return diff;
        return (
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        );
      })
      .map((d) =>
        this.serialize(d as LegalDocument, countMap.get(String(d._id)) ?? 0),
      );

    return { items, total: items.length };
  }

  async findById(id: string): Promise<SerializedLegalDocument> {
    const objectId = this.assertValidObjectId(id);
    const doc = await this.legalDocModel
      .findOne({ _id: objectId, isDeleted: false })
      .lean();
    if (!doc) {
      throw new NotFoundException("Legal document not found");
    }
    const count = await this.consentLogModel.distinct("userId", {
      documentId: id,
      action: "accepted",
    });
    return this.serialize(doc as LegalDocument, count.length);
  }

  async create(
    dto: CreateLegalDocumentDto,
    actorId: string,
  ): Promise<SerializedLegalDocument> {
    const version = dto.version.trim();
    const duplicate = await this.legalDocModel
      .findOne({ type: dto.type, version, isDeleted: false })
      .lean();
    if (duplicate) {
      throw new ConflictException(
        `Version "${version}" already exists for ${dto.type}. Choose a different version label.`,
      );
    }

    let rawSections: LegalSectionDto[] = dto.sections ?? [];
    if (dto.cloneFromId && rawSections.length === 0) {
      const sourceId = this.assertValidObjectId(dto.cloneFromId);
      const source = await this.legalDocModel
        .findOne({ _id: sourceId, isDeleted: false })
        .lean();
      if (!source) {
        throw new NotFoundException("Source document to clone not found");
      }
      rawSections = source.sections ?? [];
    }

    const sections = this.normalizeSections(rawSections);

    const created = await this.legalDocModel.create({
      type: dto.type,
      version,
      title: dto.title.trim(),
      effectiveDate: new Date(dto.effectiveDate),
      summaryOfChanges: dto.summaryOfChanges?.trim() || null,
      sections,
      status: LegalDocumentStatus.DRAFT,
      requiresReconsent: dto.requiresReconsent ?? true,
      publishedAt: null,
      publishedBy: null,
      createdBy: actorId,
      updatedBy: actorId,
      isDeleted: false,
      deletedAt: null,
    });

    return this.serialize(created.toObject() as LegalDocument, 0);
  }

  async update(
    id: string,
    dto: UpdateLegalDocumentDto,
    actorId: string,
  ): Promise<SerializedLegalDocument> {
    const objectId = this.assertValidObjectId(id);
    const existing = await this.legalDocModel.findOne({
      _id: objectId,
      isDeleted: false,
    });
    if (!existing) {
      throw new NotFoundException("Legal document not found");
    }

    if (existing.status === LegalDocumentStatus.PUBLISHED) {
      throw new BadRequestException(
        "Published versions cannot be edited. Create a new draft version and publish it instead.",
      );
    }

    if (existing.status === LegalDocumentStatus.ARCHIVED) {
      throw new BadRequestException(
        "Archived versions are read-only for audit compliance. Clone it into a new draft to make changes.",
      );
    }

    const updateFields: Record<string, unknown> = {
      updatedBy: actorId,
    };

    if (dto.version !== undefined) {
      const nextVersion = dto.version.trim();
      if (nextVersion !== existing.version) {
        const dup = await this.legalDocModel
          .findOne({
            type: existing.type,
            version: nextVersion,
            isDeleted: false,
            _id: { $ne: objectId },
          })
          .lean();
        if (dup) {
          throw new ConflictException(
            `Version "${nextVersion}" already exists for ${existing.type}.`,
          );
        }
        updateFields.version = nextVersion;
      }
    }

    if (dto.title !== undefined) updateFields.title = dto.title.trim();
    if (dto.effectiveDate !== undefined) {
      updateFields.effectiveDate = new Date(dto.effectiveDate);
    }
    if (dto.summaryOfChanges !== undefined) {
      updateFields.summaryOfChanges = dto.summaryOfChanges?.trim() || null;
    }
    if (dto.requiresReconsent !== undefined) {
      updateFields.requiresReconsent = dto.requiresReconsent;
    }
    if (dto.sections !== undefined) {
      updateFields.sections = this.normalizeSections(dto.sections);
    }

    const updated = await this.legalDocModel
      .findByIdAndUpdate(objectId, { $set: updateFields }, { new: true })
      .lean();

    if (!updated) {
      throw new NotFoundException("Legal document not found");
    }
    return this.serialize(updated as LegalDocument);
  }

  async publish(
    id: string,
    actorId: string,
    dto?: PublishLegalDocumentDto,
  ): Promise<SerializedLegalDocument> {
    const objectId = this.assertValidObjectId(id);
    const target = await this.legalDocModel
      .findOne({ _id: objectId, isDeleted: false })
      .lean();
    if (!target) {
      throw new NotFoundException("Legal document not found");
    }
    if (target.status === LegalDocumentStatus.PUBLISHED) {
      throw new BadRequestException("This version is already published.");
    }
    if (target.status === LegalDocumentStatus.ARCHIVED) {
      throw new BadRequestException(
        "Archived versions cannot be published directly. Clone it into a new draft version first.",
      );
    }
    if (!target.sections || target.sections.length === 0) {
      throw new BadRequestException(
        "Cannot publish a document with no sections. Add at least one section first.",
      );
    }

    const now = new Date();
    const published = await this.mongoTransactionService.runInTransaction(
      async (session) => {
        // Archive any currently published version of the same type first.
        await this.legalDocModel.updateMany(
          {
            type: target.type,
            status: LegalDocumentStatus.PUBLISHED,
            isDeleted: false,
            _id: { $ne: objectId },
          },
          {
            $set: {
              status: LegalDocumentStatus.ARCHIVED,
              updatedBy: actorId,
            },
          },
          { session },
        );

        const nextFields: Record<string, unknown> = {
          status: LegalDocumentStatus.PUBLISHED,
          publishedAt: now,
          publishedBy: actorId,
          updatedBy: actorId,
        };
        if (dto?.requiresReconsent !== undefined) {
          nextFields.requiresReconsent = dto.requiresReconsent;
        }
        if (dto?.effectiveDate !== undefined) {
          nextFields.effectiveDate = new Date(dto.effectiveDate);
        }
        if (dto?.summaryOfChanges !== undefined) {
          nextFields.summaryOfChanges = dto.summaryOfChanges.trim() || null;
        }

        const updatedDoc = await this.legalDocModel
          .findByIdAndUpdate(
            objectId,
            { $set: nextFields },
            { new: true, session },
          )
          .lean();

        const effectiveRequiresReconsent =
          dto?.requiresReconsent ?? !!target.requiresReconsent;
        if (updatedDoc && effectiveRequiresReconsent) {
          // Reset consentGiven = false for public users so ConsentGuard blocks
          // application access until they review and accept the newly published policy.
          await this.userRepo.updateMany(
            {
              role: UserRole.USER,
              isDeleted: { $ne: true },
              consentGiven: true,
            },
            { $set: { consentGiven: false } } as Record<string, unknown>,
            session,
          );
        }

        return updatedDoc;
      },
    );

    if (!published) {
      throw new NotFoundException("Legal document not found");
    }
    const serialized = this.serialize(published as LegalDocument);

    const shouldNotify = dto?.notifyUsersByEmail ?? true;
    if (shouldNotify) {
      serialized.emailNotification =
        await this.notifyUsersOfPolicyUpdate(serialized);
    } else {
      serialized.emailNotification = { triggered: false, recipientCount: 0 };
    }

    return serialized;
  }

  /**
   * Queues branded policy-update notification emails to all active public users
   * with a linked email address. Runs the SMTP send loop asynchronously in small
   * batches so the Super Admin publish/update request returns immediately.
   */
  private async notifyUsersOfPolicyUpdate(
    doc: SerializedLegalDocument,
  ): Promise<{ triggered: boolean; recipientCount: number }> {
    if (!this.emailService) {
      this.logger.warn(
        `EmailService unavailable; skipped policy update emails for ${doc.type} v${doc.version}`,
      );
      return { triggered: false, recipientCount: 0 };
    }

    try {
      const users = await this.userRepo.find({
        isDeleted: { $ne: true },
        role: UserRole.USER,
        verificationStatus: {
          $nin: [VerificationStatus.BANNED, VerificationStatus.REJECTED],
        },
        email: { $type: "string", $ne: "" },
      });

      const seen = new Set<string>();
      const recipients: Array<{ email: string; name?: string | null }> = [];
      for (const user of users) {
        const email = user.email?.trim().toLowerCase();
        if (!email || !email.includes("@") || seen.has(email)) continue;
        seen.add(email);
        recipients.push({ email, name: user.name });
      }

      if (recipients.length === 0) {
        this.logger.log(
          `No users with linked emails found for ${doc.type} v${doc.version} update notification`,
        );
        return { triggered: true, recipientCount: 0 };
      }

      const rawBaseUrl = (
        process.env.FRONTEND_URL ||
        process.env.WEB_APP_URL ||
        ""
      )
        .trim()
        .replace(/\/+$/, "");
      const policyUrl = rawBaseUrl
        ? `${rawBaseUrl}/home/${doc.type === LegalDocumentType.PRIVACY ? "privacy" : "terms"}`
        : null;

      const emailService = this.emailService;
      const BATCH_SIZE = 5;

      // Fire-and-forget batched delivery so SMTP latency never times out the publish request.
      void (async () => {
        let sent = 0;
        let failed = 0;
        for (let i = 0; i < recipients.length; i += BATCH_SIZE) {
          const batch = recipients.slice(i, i + BATCH_SIZE);
          const results = await Promise.allSettled(
            batch.map((recipient) => {
              const { subject, text, html } = buildLegalPolicyUpdatedEmail({
                recipientName: recipient.name,
                documentType: doc.type,
                title: doc.title,
                version: doc.version,
                effectiveDate: doc.effectiveDate,
                summaryOfChanges: doc.summaryOfChanges,
                requiresReconsent: doc.requiresReconsent,
                policyUrl,
              });
              return emailService.sendSyncEmailToUser(
                recipient.email,
                subject,
                text,
                html,
              );
            }),
          );
          for (const res of results) {
            if (res.status === "fulfilled") sent += 1;
            else failed += 1;
          }
        }
        this.logger.log(
          `Policy update emails for ${doc.type} v${doc.version}: sent ${sent}/${recipients.length} (${failed} failed)`,
        );
      })().catch((err) => {
        this.logger.error(
          `Unexpected error sending policy update emails for ${doc.type} v${doc.version}`,
          err instanceof Error ? err.stack : String(err),
        );
      });

      return { triggered: true, recipientCount: recipients.length };
    } catch (err) {
      this.logger.error(
        `Failed to prepare policy update email recipients for ${doc.type} v${doc.version}`,
        err instanceof Error ? err.stack : String(err),
      );
      return { triggered: false, recipientCount: 0 };
    }
  }

  async remove(id: string, actorId: string): Promise<{ deleted: true; id: string }> {
    const objectId = this.assertValidObjectId(id);
    const existing = await this.legalDocModel
      .findOne({ _id: objectId, isDeleted: false })
      .lean();
    if (!existing) {
      throw new NotFoundException("Legal document not found");
    }

    if (existing.status === LegalDocumentStatus.PUBLISHED) {
      throw new BadRequestException(
        "Cannot delete the currently published version. Publish a replacement version first.",
      );
    }

    if (existing.status === LegalDocumentStatus.ARCHIVED) {
      const consentCount = await this.consentLogModel.countDocuments({
        documentId: id,
      });
      if (consentCount > 0) {
        throw new BadRequestException(
          "Cannot delete an archived version that users have consented to (retained for DPDP audit compliance).",
        );
      }
    }

    await this.legalDocModel.updateOne(
      { _id: objectId },
      {
        $set: {
          isDeleted: true,
          deletedAt: new Date(),
          updatedBy: actorId,
        },
      },
    );

    return { deleted: true, id };
  }
}

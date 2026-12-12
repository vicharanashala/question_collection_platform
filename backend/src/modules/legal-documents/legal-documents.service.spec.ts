import {
  BadRequestException,
  NotFoundException,
} from "@nestjs/common";
import { Test, TestingModule } from "@nestjs/testing";
import { getModelToken } from "@nestjs/mongoose";
import { Types } from "mongoose";
import {
  LegalDocumentStatus,
  LegalDocumentType,
  NotificationTriggerType,
  NotificationType,
} from "../../shared/classes/enums";
import { LegalDocument } from "../../shared/database/mongodb/schemas/legal-document.schema";
import { UserConsentLog } from "../../shared/database/mongodb/schemas/user-consent-log.schema";
import { MongoTransactionService } from "../../shared/database/mongodb/mongo-transaction.service";
import { REPOSITORY_TOKENS } from "../../shared/database/repositories";
import { EmailService } from "../auth/email.service";
import { LegalDocumentsService } from "./legal-documents.service";

function makeLeanQuery<T>(value: T) {
  return {
    lean: jest.fn().mockResolvedValue(value),
    sort: jest.fn().mockReturnValue({
      lean: jest.fn().mockResolvedValue(value),
    }),
  };
}

describe("LegalDocumentsService", () => {
  let service: LegalDocumentsService;

  const legalDocModel = {
    find: jest.fn(),
    findOne: jest.fn(),
    findByIdAndUpdate: jest.fn(),
    create: jest.fn(),
    updateMany: jest.fn(),
    updateOne: jest.fn(),
  };

  const consentLogModel = {
    insertMany: jest.fn(),
    aggregate: jest.fn(),
    distinct: jest.fn(),
    countDocuments: jest.fn(),
  };

  const userRepo = {
    findOne: jest.fn(),
    find: jest.fn().mockResolvedValue([]),
    update: jest.fn(),
    updateMany: jest.fn().mockResolvedValue({ affected: 0 }),
  };

  const emailService = {
    sendSyncEmailToUser: jest.fn().mockResolvedValue(undefined),
  };

  const notificationRepo = {
    insertMany: jest.fn().mockImplementation((docs: unknown[]) => Promise.resolve(docs.length)),
  };

  const mockSession = { id: "mock-session" };
  const mongoTransactionService = {
    runInTransaction: jest.fn((fn: (session: unknown) => Promise<unknown>) =>
      fn(mockSession),
    ),
  };

  const sampleId = new Types.ObjectId().toHexString();
  const sourceId = new Types.ObjectId().toHexString();
  const now = new Date("2026-06-15T00:00:00.000Z");

  const makeDoc = (overrides: Record<string, unknown> = {}) => ({
    _id: new Types.ObjectId(sampleId),
    type: LegalDocumentType.TERMS,
    version: "1.0",
    title: "Terms of Service",
    effectiveDate: now,
    summaryOfChanges: "Initial version",
    sections: [
      { id: "1", title: "Introduction", body: "Welcome to AnnaDatha.", order: 1 },
    ],
    status: LegalDocumentStatus.DRAFT,
    requiresReconsent: true,
    publishedAt: null,
    publishedBy: null,
    createdBy: "super-admin-1",
    updatedBy: "super-admin-1",
    createdAt: now,
    updatedAt: now,
    isDeleted: false,
    deletedAt: null,
    ...overrides,
  });

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        LegalDocumentsService,
        { provide: getModelToken(LegalDocument.name), useValue: legalDocModel },
        { provide: getModelToken(UserConsentLog.name), useValue: consentLogModel },
        { provide: REPOSITORY_TOKENS.User, useValue: userRepo },
        { provide: MongoTransactionService, useValue: mongoTransactionService },
        { provide: EmailService, useValue: emailService },
        { provide: REPOSITORY_TOKENS.Notification, useValue: notificationRepo },
      ],
    }).compile();

    service = module.get(LegalDocumentsService);
  });

  describe("create", () => {
    it("auto-increments version (1.0 -> 1.1), sets fixed title, and normalizes sections", async () => {
      legalDocModel.find.mockReturnValueOnce(makeLeanQuery([{ version: "1.0" }]));
      const createdDoc = makeDoc({
        version: "1.1",
        sections: [
          { id: "1", title: "First", body: "First body", order: 1 },
          { id: "2", title: "Second", body: "Second body", order: 2 },
        ],
      });
      legalDocModel.create.mockResolvedValueOnce({
        toObject: () => createdDoc,
      });

      const res = await service.create(
        {
          type: LegalDocumentType.TERMS,
          effectiveDate: "2026-07-01",
          summaryOfChanges: "Updated payout rules",
          sections: [
            { title: "Second", body: "Second body", order: 2 },
            { title: "First", body: "First body", order: 1 },
          ],
        },
        "admin-1",
      );

      expect(legalDocModel.create).toHaveBeenCalledWith(
        expect.objectContaining({
          type: LegalDocumentType.TERMS,
          version: "1.1",
          title: "Terms of Service",
          summaryOfChanges: "Updated payout rules",
          status: LegalDocumentStatus.DRAFT,
          requiresReconsent: true,
          sections: [
            { id: "1", title: "First", body: "First body", order: 1 },
            { id: "2", title: "Second", body: "Second body", order: 2 },
          ],
        }),
      );
      expect(res.version).toBe("1.1");
      expect(res.status).toBe(LegalDocumentStatus.DRAFT);
    });

    it("rolls version over cleanly from 1.9 to 2.0", async () => {
      legalDocModel.find.mockReturnValueOnce(
        makeLeanQuery([{ version: "1.0" }, { version: "1.8" }, { version: "1.9" }]),
      );
      legalDocModel.create.mockResolvedValueOnce({
        toObject: () =>
          makeDoc({
            type: LegalDocumentType.PRIVACY,
            title: "Privacy Policy",
            version: "2.0",
          }),
      });

      const res = await service.create(
        {
          type: LegalDocumentType.PRIVACY,
          effectiveDate: "2026-09-01",
          summaryOfChanges: "Major DPDP update",
          sections: [{ title: "Intro", body: "Updated" }],
        },
        "admin-1",
      );

      expect(legalDocModel.create).toHaveBeenCalledWith(
        expect.objectContaining({
          version: "2.0",
          title: "Privacy Policy",
        }),
      );
      expect(res.version).toBe("2.0");
    });

    it("rejects creating a draft without summaryOfChanges", async () => {
      await expect(
        service.create(
          {
            type: LegalDocumentType.TERMS,
            effectiveDate: "2026-07-01",
            summaryOfChanges: "   ",
          },
          "admin-1",
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it("clones sections from cloneFromId when sections are not supplied", async () => {
      const sourceSections = [
        { id: "1", title: "Cloned Clause", body: "Cloned body", order: 1 },
      ];
      legalDocModel.find.mockReturnValueOnce(makeLeanQuery([{ version: "1.9" }]));
      legalDocModel.findOne.mockReturnValueOnce(
        makeLeanQuery(
          makeDoc({ _id: new Types.ObjectId(sourceId), sections: sourceSections }),
        ),
      );
      legalDocModel.create.mockResolvedValueOnce({
        toObject: () => makeDoc({ version: "2.0", sections: sourceSections }),
      });

      const res = await service.create(
        {
          type: LegalDocumentType.TERMS,
          effectiveDate: "2026-08-01",
          summaryOfChanges: "Cloned draft update",
          cloneFromId: sourceId,
        },
        "admin-1",
      );

      expect(res.sections).toHaveLength(1);
      expect(res.sections[0].title).toBe("Cloned Clause");
    });
  });

  describe("update", () => {
    it("updates a DRAFT document cleanly", async () => {
      const draft = makeDoc({
        status: LegalDocumentStatus.DRAFT,
        version: "1.1",
      });
      const updated = {
        ...draft,
        sections: [{ id: "1", title: "Introduction", body: "Updated draft.", order: 1 }],
      };
      legalDocModel.findOne.mockResolvedValueOnce(draft);
      legalDocModel.findByIdAndUpdate.mockReturnValueOnce(makeLeanQuery(updated));

      const res = await service.update(
        sampleId,
        {
          summaryOfChanges: "Updated draft summary",
          sections: [{ title: "Introduction", body: "Updated draft." }],
        },
        "admin-1",
      );

      expect(res.sections[0].body).toBe("Updated draft.");
      expect(res.status).toBe(LegalDocumentStatus.DRAFT);
    });

    it("rejects editing a PUBLISHED document", async () => {
      legalDocModel.findOne.mockResolvedValueOnce(
        makeDoc({ status: LegalDocumentStatus.PUBLISHED, version: "1.0" }),
      );

      await expect(
        service.update(
          sampleId,
          { sections: [{ title: "Introduction", body: "Attempted live edit" }] },
          "admin-1",
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it("rejects editing an ARCHIVED document", async () => {
      legalDocModel.findOne.mockResolvedValueOnce(
        makeDoc({ status: LegalDocumentStatus.ARCHIVED }),
      );

      await expect(
        service.update(sampleId, { summaryOfChanges: "Edited" }, "admin-1"),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe("publish", () => {
    it("archives previous published version and publishes target inside a transaction", async () => {
      const draft = makeDoc({ status: LegalDocumentStatus.DRAFT, version: "1.1" });
      const published = makeDoc({
        status: LegalDocumentStatus.PUBLISHED,
        version: "1.1",
        requiresReconsent: true,
        publishedAt: now,
        publishedBy: "admin-1",
      });
      legalDocModel.findOne.mockReturnValueOnce(makeLeanQuery(draft));
      legalDocModel.updateMany.mockResolvedValueOnce({ modifiedCount: 1 });
      legalDocModel.findByIdAndUpdate.mockReturnValueOnce(makeLeanQuery(published));

      const res = await service.publish(sampleId, "admin-1", {
        requiresReconsent: true,
        summaryOfChanges: "Material DPDP update",
      });

      expect(mongoTransactionService.runInTransaction).toHaveBeenCalledTimes(1);
      expect(legalDocModel.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          type: LegalDocumentType.TERMS,
          status: LegalDocumentStatus.PUBLISHED,
          isDeleted: false,
        }),
        expect.objectContaining({
          $set: expect.objectContaining({ status: LegalDocumentStatus.ARCHIVED }),
        }),
        { session: mockSession },
      );
      expect(res.status).toBe(LegalDocumentStatus.PUBLISHED);
      expect(res.requiresReconsent).toBe(true);
      expect(res.emailNotification).toEqual({
        triggered: true,
        recipientCount: 0,
        inAppRecipientCount: 0,
      });
      expect(userRepo.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          role: "user",
          "consent.given": true,
        }),
        { $set: { "consent.given": false } },
        mockSession,
      );
    });

    it("does not reset users consentGiven when publishing with requiresReconsent = false", async () => {
      const draft = makeDoc({
        status: LegalDocumentStatus.DRAFT,
        version: "1.2",
        requiresReconsent: false,
      });
      const published = makeDoc({
        status: LegalDocumentStatus.PUBLISHED,
        version: "1.2",
        requiresReconsent: false,
      });
      legalDocModel.findOne.mockReturnValueOnce(makeLeanQuery(draft));
      legalDocModel.updateMany.mockResolvedValueOnce({ modifiedCount: 1 });
      legalDocModel.findByIdAndUpdate.mockReturnValueOnce(makeLeanQuery(published));

      const res = await service.publish(sampleId, "admin-1", {
        requiresReconsent: false,
      });

      expect(res.requiresReconsent).toBe(false);
      expect(userRepo.updateMany).not.toHaveBeenCalled();
    });

    it("always sends both in-app notifications and deduplicated emails when publishing a policy", async () => {
      const draft = makeDoc({
        type: LegalDocumentType.PRIVACY,
        title: "Privacy Policy",
        status: LegalDocumentStatus.DRAFT,
        version: "1.1",
      });
      const published = makeDoc({
        type: LegalDocumentType.PRIVACY,
        title: "Privacy Policy",
        status: LegalDocumentStatus.PUBLISHED,
        version: "1.1",
        summaryOfChanges: "Updated data retention section",
        requiresReconsent: true,
        publishedAt: now,
        publishedBy: "admin-1",
      });
      legalDocModel.findOne.mockReturnValueOnce(makeLeanQuery(draft));
      legalDocModel.updateMany.mockResolvedValueOnce({ modifiedCount: 1 });
      legalDocModel.findByIdAndUpdate.mockReturnValueOnce(makeLeanQuery(published));
      userRepo.find.mockResolvedValueOnce([
        { id: "u1", name: "Asha", email: "asha@example.com" },
        { id: "u2", name: "Asha Dup", email: "ASHA@example.com" },
        { id: "u3", name: "Ravi", email: "ravi@example.com" },
        { id: "u4", name: "No Email", email: null },
      ]);

      const res = await service.publish(sampleId, "admin-1", {
        requiresReconsent: true,
        summaryOfChanges: "Updated data retention section",
      });

      // Allow the fire-and-forget batch microtask to settle
      await new Promise((resolve) => setImmediate(resolve));

      expect(res.emailNotification).toEqual({
        triggered: true,
        recipientCount: 2,
        inAppRecipientCount: 4,
      });
      expect(notificationRepo.insertMany).toHaveBeenCalledWith(
        expect.arrayContaining([
          expect.objectContaining({
            userId: "u1",
            type: NotificationType.LEGAL_POLICY_UPDATED,
            triggerType: NotificationTriggerType.SYSTEM,
            title: "Privacy Policy Updated (v1.1)",
            isRead: false,
          }),
          expect.objectContaining({
            userId: "u4",
            type: NotificationType.LEGAL_POLICY_UPDATED,
          }),
        ]),
      );
      expect(emailService.sendSyncEmailToUser).toHaveBeenCalledTimes(2);
      expect(emailService.sendSyncEmailToUser).toHaveBeenCalledWith(
        "asha@example.com",
        "AnnaDatha Privacy Policy Updated (v1.1)",
        expect.stringContaining("Updated data retention section"),
        expect.stringContaining("Privacy Policy Updated"),
      );
      expect(emailService.sendSyncEmailToUser).toHaveBeenCalledWith(
        "ravi@example.com",
        "AnnaDatha Privacy Policy Updated (v1.1)",
        expect.any(String),
        expect.any(String),
      );
    });

    it("blocks publishing a draft without summaryOfChanges", async () => {
      legalDocModel.findOne.mockReturnValueOnce(
        makeLeanQuery(
          makeDoc({ status: LegalDocumentStatus.DRAFT, summaryOfChanges: null }),
        ),
      );

      await expect(service.publish(sampleId, "admin-1")).rejects.toThrow(
        BadRequestException,
      );
    });

    it("blocks publishing a draft with no sections", async () => {
      legalDocModel.findOne.mockReturnValueOnce(
        makeLeanQuery(makeDoc({ status: LegalDocumentStatus.DRAFT, sections: [] })),
      );

      await expect(service.publish(sampleId, "admin-1")).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  describe("remove", () => {
    it("soft-deletes a DRAFT document", async () => {
      legalDocModel.findOne.mockReturnValueOnce(
        makeLeanQuery(makeDoc({ status: LegalDocumentStatus.DRAFT })),
      );
      legalDocModel.updateOne.mockResolvedValueOnce({ modifiedCount: 1 });

      const res = await service.remove(sampleId, "admin-1");
      expect(res).toEqual({ deleted: true, id: sampleId });
      expect(legalDocModel.updateOne).toHaveBeenCalledTimes(1);
    });

    it("blocks deleting a PUBLISHED document", async () => {
      legalDocModel.findOne.mockReturnValueOnce(
        makeLeanQuery(makeDoc({ status: LegalDocumentStatus.PUBLISHED })),
      );

      await expect(service.remove(sampleId, "admin-1")).rejects.toThrow(
        BadRequestException,
      );
    });

    it("blocks deleting any ARCHIVED document (retained for comparisons)", async () => {
      legalDocModel.findOne.mockReturnValueOnce(
        makeLeanQuery(makeDoc({ status: LegalDocumentStatus.ARCHIVED })),
      );

      await expect(service.remove(sampleId, "admin-1")).rejects.toThrow(
        BadRequestException,
      );
    });

    it("throws NotFoundException for an invalid ObjectId", async () => {
      await expect(service.remove("not-an-id", "admin-1")).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe("getConsentStatus & acceptDocuments", () => {
    const termsId = new Types.ObjectId().toHexString();
    const privacyId = new Types.ObjectId().toHexString();

    const activeTerms = makeDoc({
      _id: new Types.ObjectId(termsId),
      type: LegalDocumentType.TERMS,
      version: "2.0",
      status: LegalDocumentStatus.PUBLISHED,
      requiresReconsent: true,
    });
    const activePrivacy = makeDoc({
      _id: new Types.ObjectId(privacyId),
      type: LegalDocumentType.PRIVACY,
      version: "1.0",
      status: LegalDocumentStatus.PUBLISHED,
      requiresReconsent: false,
    });

    it("flags needsReconsent when active doc requires re-consent and user has an older version", async () => {
      userRepo.findOne.mockResolvedValueOnce({
        _id: "user-1",
        acceptedTermsVersion: "1.0",
        acceptedTermsDocId: "old-id",
        acceptedPrivacyVersion: "1.0",
        acceptedPrivacyDocId: privacyId,
      });
      legalDocModel.find.mockReturnValueOnce(
        makeLeanQuery([activeTerms, activePrivacy]),
      );

      const status = await service.getConsentStatus("user-1");

      expect(status.needsReconsent).toBe(true);
      expect(status.pendingDocuments).toHaveLength(1);
      expect(status.pendingDocuments[0].type).toBe(LegalDocumentType.TERMS);
      expect(status.pendingDocuments[0].version).toBe("2.0");
    });

    it("records acceptance, updates user versions, writes consent log, and clears needsReconsent", async () => {
      userRepo.findOne
        .mockResolvedValueOnce({
          _id: "user-1",
          consentGiven: false,
          acceptedTermsVersion: "1.0",
          acceptedPrivacyVersion: "1.0",
        })
        .mockResolvedValueOnce({
          _id: "user-1",
          consentGiven: true,
          acceptedTermsVersion: "2.0",
          acceptedTermsDocId: termsId,
          acceptedPrivacyVersion: "1.0",
          acceptedPrivacyDocId: privacyId,
        });
      legalDocModel.find
        .mockReturnValueOnce(makeLeanQuery([activeTerms, activePrivacy]))
        .mockReturnValueOnce(makeLeanQuery([activeTerms, activePrivacy]));
      userRepo.update.mockResolvedValueOnce(undefined);
      consentLogModel.insertMany.mockResolvedValueOnce([]);

      const result = await service.acceptDocuments(
        "user-1",
        [LegalDocumentType.TERMS],
        { ipAddress: "127.0.0.1", userAgent: "jest" },
      );

      expect(userRepo.update).toHaveBeenCalledWith(
        "user-1",
        expect.objectContaining({
          "consent.given": true,
          "consent.acceptedTermsVersion": "2.0",
          "consent.acceptedTermsDocId": termsId,
        }),
      );
      expect(consentLogModel.insertMany).toHaveBeenCalledWith([
        expect.objectContaining({
          userId: "user-1",
          documentType: LegalDocumentType.TERMS,
          documentId: termsId,
          version: "2.0",
          action: "accepted",
          ipAddress: "127.0.0.1",
          userAgent: "jest",
        }),
      ]);
      expect(result.accepted).toEqual([
        { type: LegalDocumentType.TERMS, version: "2.0", documentId: termsId },
      ]);
      expect(result.consentStatus.needsReconsent).toBe(false);
    });
  });
});

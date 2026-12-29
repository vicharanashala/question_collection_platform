import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from "@nestjs/common";
import { Types } from "mongoose";
import { UserRole } from "../../shared/classes/enums";
import { DataRetentionService } from "./data-retention.service";
import { msUntilNextIstRun } from "./data-retention.scheduler";

function mockQuery<T>(resolvedValue: T) {
  const query: any = {
    lean: jest.fn().mockResolvedValue(resolvedValue),
    session: jest.fn().mockReturnThis(),
    limit: jest.fn().mockReturnThis(),
    sort: jest.fn().mockReturnThis(),
  };
  return query;
}

describe("DataRetentionService", () => {
  let service: DataRetentionService;
  let userModel: any;
  let holdModel: any;
  let questionModel: any;
  let finalQuestionModel: any;
  let agriEntityModel: any;
  let paymentDetailModel: any;
  let notificationModel: any;
  let walletModel: any;
  let transactionModel: any;
  let withdrawalModel: any;
  let reportModel: any;
  let reportReplyModel: any;
  let auditLogModel: any;
  let consentLogModel: any;
  let mongoTransactionService: any;
  let sessionService: any;
  let storageService: any;
  let emailService: any;
  let redisService: any;

  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env = { ...originalEnv };
    delete process.env.RETENTION_DELETE_AUDIO_ON_ERASURE;
    delete process.env.DATA_RETENTION_DAYS;
    delete process.env.AUDIT_LOG_RETENTION_DAYS;

    userModel = {
      findOne: jest.fn(),
      findById: jest.fn(),
      find: jest.fn(),
      countDocuments: jest.fn(),
      updateOne: jest.fn().mockResolvedValue({ modifiedCount: 1 }),
    };
    holdModel = {
      create: jest
        .fn()
        .mockResolvedValue([{ _id: new Types.ObjectId("660000000000000000000099") }]),
      countDocuments: jest.fn().mockResolvedValue(0),
      deleteMany: jest.fn().mockResolvedValue({ deletedCount: 0 }),
    };
    questionModel = {
      find: jest.fn().mockReturnValue(mockQuery([])),
      countDocuments: jest.fn().mockResolvedValue(0),
      updateMany: jest.fn().mockResolvedValue({ modifiedCount: 3 }),
    };
    finalQuestionModel = {
      updateMany: jest.fn().mockResolvedValue({ modifiedCount: 2 }),
    };
    agriEntityModel = {
      countDocuments: jest.fn().mockResolvedValue(0),
      updateMany: jest.fn().mockResolvedValue({ modifiedCount: 1 }),
    };
    paymentDetailModel = {
      updateMany: jest.fn().mockResolvedValue({ modifiedCount: 1 }),
    };
    notificationModel = {
      deleteMany: jest.fn().mockResolvedValue({ deletedCount: 5 }),
    };
    walletModel = {
      findOne: jest.fn().mockReturnValue(mockQuery(null)),
      find: jest.fn().mockReturnValue(mockQuery([])),
      deleteMany: jest.fn().mockResolvedValue({ deletedCount: 0 }),
    };
    transactionModel = {
      countDocuments: jest.fn().mockResolvedValue(0),
    };
    withdrawalModel = {
      findOne: jest.fn().mockReturnValue(mockQuery(null)),
      countDocuments: jest.fn().mockResolvedValue(0),
    };
    reportModel = {
      find: jest.fn().mockReturnValue(mockQuery([])),
      countDocuments: jest.fn().mockResolvedValue(0),
      updateMany: jest.fn().mockResolvedValue({ modifiedCount: 1 }),
      deleteMany: jest.fn().mockResolvedValue({ deletedCount: 0 }),
    };
    reportReplyModel = {
      deleteMany: jest.fn().mockResolvedValue({ deletedCount: 0 }),
    };
    auditLogModel = {
      findOne: jest.fn().mockReturnValue(mockQuery(null)),
      countDocuments: jest.fn().mockResolvedValue(0),
      deleteMany: jest.fn().mockResolvedValue({ deletedCount: 0 }),
    };
    consentLogModel = {
      countDocuments: jest.fn().mockResolvedValue(0),
      updateMany: jest.fn().mockResolvedValue({ modifiedCount: 0 }),
      deleteMany: jest.fn().mockResolvedValue({ deletedCount: 0 }),
    };
    mongoTransactionService = {
      runInTransaction: jest.fn(async (cb: (session: any) => Promise<void>) => {
        await cb({ id: "mock-session" });
      }),
    };
    sessionService = {
      revokeUser: jest.fn().mockResolvedValue(undefined),
    };
    storageService = {
      delete: jest.fn().mockResolvedValue(undefined),
    };
    emailService = {
      sendSyncEmailToUser: jest.fn().mockResolvedValue(undefined),
    };
    redisService = {
      del: jest.fn().mockResolvedValue(1),
    };

    service = new DataRetentionService(
      userModel,
      holdModel,
      questionModel,
      finalQuestionModel,
      agriEntityModel,
      paymentDetailModel,
      notificationModel,
      walletModel,
      transactionModel,
      withdrawalModel,
      reportModel,
      reportReplyModel,
      auditLogModel,
      consentLogModel,
      mongoTransactionService,
      sessionService,
      storageService,
      emailService,
      redisService,
    );
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  describe("checkDeletionEligibility", () => {
    const userId = new Types.ObjectId().toHexString();

    it("returns eligible=true with counts when no pending withdrawals exist", async () => {
      userModel.findOne.mockReturnValue(
        mockQuery({ _id: new Types.ObjectId(userId), role: UserRole.USER }),
      );
      withdrawalModel.countDocuments.mockResolvedValue(0);
      walletModel.findOne.mockReturnValue(mockQuery({ balance: 150 }));
      questionModel.countDocuments.mockResolvedValue(12);
      agriEntityModel.countDocuments.mockResolvedValue(4);

      const res = await service.checkDeletionEligibility(userId);

      expect(res).toEqual({
        eligible: true,
        blockedReason: null,
        pendingWithdrawalsCount: 0,
        walletBalance: 150,
        questionsCount: 12,
        agriEntitiesCount: 4,
        retentionDays: 180,
      });
    });

    it("returns eligible=false when pending or processing withdrawals exist", async () => {
      userModel.findOne.mockReturnValue(
        mockQuery({ _id: new Types.ObjectId(userId), role: UserRole.USER }),
      );
      withdrawalModel.countDocuments.mockResolvedValue(2);
      walletModel.findOne.mockReturnValue(mockQuery({ balance: 500 }));
      questionModel.countDocuments.mockResolvedValue(3);
      agriEntityModel.countDocuments.mockResolvedValue(0);

      const res = await service.checkDeletionEligibility(userId);

      expect(res.eligible).toBe(false);
      expect(res.blockedReason).toContain("pending or processing withdrawal");
      expect(res.pendingWithdrawalsCount).toBe(2);
    });

    it("throws ForbiddenException for staff accounts", async () => {
      userModel.findOne.mockReturnValue(
        mockQuery({ _id: new Types.ObjectId(userId), role: UserRole.ADMIN }),
      );

      await expect(service.checkDeletionEligibility(userId)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it("throws NotFoundException for invalid ObjectId", async () => {
      await expect(service.checkDeletionEligibility("bad-id")).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe("eraseUserAccount", () => {
    const userId = new Types.ObjectId().toHexString();
    const baseUser = {
      _id: new Types.ObjectId(userId),
      name: "Ramesh Kumar",
      mobileNumber: "9876543210",
      username: "RameshK",
      email: "ramesh@example.com",
      role: UserRole.USER,
      auth: { tokenVersion: 2 },
      anonymizedAt: null,
    };

    it("blocks erasure if the user has an open withdrawal", async () => {
      userModel.findById.mockReturnValue(mockQuery(baseUser));
      withdrawalModel.findOne.mockReturnValue(
        mockQuery({ _id: new Types.ObjectId(), status: "pending" }),
      );

      await expect(
        service.eraseUserAccount(userId, { deletedBy: "user" }),
      ).rejects.toThrow(BadRequestException);
      expect(holdModel.create).not.toHaveBeenCalled();
      expect(userModel.updateOne).not.toHaveBeenCalled();
    });

    it("rejects deleting a super_admin", async () => {
      userModel.findById.mockReturnValue(
        mockQuery({ ...baseUser, role: UserRole.SUPER_ADMIN }),
      );

      await expect(
        service.eraseUserAccount(userId, { deletedBy: "admin" }),
      ).rejects.toThrow(ForbiddenException);
    });

    it("anonymises PII, creates 180-day hold, preserves de-linked audio by default, revokes sessions, and emails confirmation", async () => {
      userModel.findById.mockReturnValue(mockQuery(baseUser));
      withdrawalModel.findOne.mockReturnValue(mockQuery(null));

      const res = await service.eraseUserAccount(userId, {
        deletedBy: "user",
        reason: "No longer needed",
      });

      // 1. Minimal 180-day IT Rules hold written
      expect(holdModel.create).toHaveBeenCalledTimes(1);
      const [holdDocs] = holdModel.create.mock.calls[0];
      expect(holdDocs[0].originalUserId).toBe(userId);
      expect(holdDocs[0].mobileNumber).toBe("9876543210");
      expect(holdDocs[0].email).toBe("ramesh@example.com");
      expect(holdDocs[0].deletedBy).toBe("user");
      const holdDeltaDays = Math.round(
        (holdDocs[0].expiresAt.getTime() - holdDocs[0].deletedAt.getTime()) /
          (24 * 60 * 60 * 1000),
      );
      expect(holdDeltaDays).toBe(180);

      // 2. Users document tombstoned
      const [, userUpdate] = userModel.updateOne.mock.calls[0];
      expect(userUpdate.$set.name).toBe("Deleted User");
      expect(userUpdate.$set.mobileNumber).toBeNull();
      expect(userUpdate.$set.email).toBeNull();
      expect(userUpdate.$set.username).toBeNull();
      expect(userUpdate.$set.profileData).toBeNull();
      expect(userUpdate.$set["auth.emailOtp.hash"]).toBeNull();
      expect(userUpdate.$set["personal.age"]).toBeNull();
      expect(userUpdate.$set["location.block"]).toBeNull();
      expect(userUpdate.$set["integrations.expoPushToken"]).toBeNull();
      expect(userUpdate.$set["consent.given"]).toBe(false);
      expect(userUpdate.$set["auth.tokenVersion"]).toBe(3);
      expect(userUpdate.$set.isDeleted).toBe(true);
      expect(userUpdate.$set.anonymizedAt).toBeInstanceOf(Date);

      // 3. Payment details scrubbed, notifications hard-deleted, consent logs stamped with +180d TTL
      expect(paymentDetailModel.updateMany).toHaveBeenCalledTimes(1);
      expect(notificationModel.deleteMany).toHaveBeenCalledWith(
        { userId },
        expect.any(Object),
      );
      expect(consentLogModel.updateMany).toHaveBeenCalledWith(
        { userId, expiresAt: null },
        { $set: { expiresAt: holdDocs[0].expiresAt } },
        expect.any(Object),
      );

      // 4. Agricultural knowledge de-identified; audioUrls NOT cleared by default
      const [, qUpdate] = questionModel.updateMany.mock.calls[0];
      expect(qUpdate.$set).toEqual({ deviceInfo: null, "location.block": null });
      expect(qUpdate.$unset).toEqual({
        "location.captured.latitude": "",
        "location.captured.longitude": "",
        "location.captured.village": "",
        "location.captured.block": "",
      });
      expect(storageService.delete).not.toHaveBeenCalled();

      // 5. Post-transaction cleanup: sessions, Redis username, confirmation email
      expect(sessionService.revokeUser).toHaveBeenCalledWith(userId);
      expect(redisService.del).toHaveBeenCalledWith("username:rameshk");
      expect(emailService.sendSyncEmailToUser).toHaveBeenCalledWith(
        "ramesh@example.com",
        expect.stringContaining("Account Has Been Deleted"),
        expect.stringContaining("660000000000000000000099"),
        expect.stringContaining("180"),
      );

      expect(res.preservedKnowledge).toEqual({
        questionsDeidentified: 3,
        finalQuestionsDeidentified: 2,
        agriEntitiesDeidentified: 1,
      });
      expect(res.erased).toEqual({
        paymentDetailsScrubbed: 1,
        notificationsDeleted: 5,
        reportsSoftDeleted: 1,
        audioFilesDeleted: 0,
      });
    });

    it("deletes GCS audio files and clears audioUrls when RETENTION_DELETE_AUDIO_ON_ERASURE=true", async () => {
      process.env.RETENTION_DELETE_AUDIO_ON_ERASURE = "true";
      userModel.findById.mockReturnValue(mockQuery(baseUser));
      withdrawalModel.findOne.mockReturnValue(mockQuery(null));
      questionModel.find.mockReturnValue(
        mockQuery([
          { media: { audioUrls: ["gs://bucket/a1.wav", "gs://bucket/a2.wav"] } },
        ]),
      );

      const res = await service.eraseUserAccount(userId, {
        deletedBy: "admin",
        actorId: "admin-1",
      });

      const [, qUpdate] = questionModel.updateMany.mock.calls[0];
      expect(qUpdate.$set["media.audioUrls"]).toEqual([]);
      expect(storageService.delete).toHaveBeenCalledTimes(2);
      expect(storageService.delete).toHaveBeenCalledWith("gs://bucket/a1.wav");
      expect(storageService.delete).toHaveBeenCalledWith("gs://bucket/a2.wav");
      expect(res.erased.audioFilesDeleted).toBe(2);
    });
  });

  describe("runRetentionPurge", () => {
    it("performs zero mutations on dryRun=true and reports eligible counts", async () => {
      const oldUserId = new Types.ObjectId();
      const emptyWalletId = new Types.ObjectId();
      const activeWalletId = new Types.ObjectId();

      userModel.find
        .mockReturnValueOnce(mockQuery([])) // legacy users list
        .mockReturnValueOnce(mockQuery([{ _id: oldUserId }])); // old deleted users for wallet check
      userModel.countDocuments.mockResolvedValue(4);
      walletModel.find.mockReturnValue(
        mockQuery([
          { _id: emptyWalletId, userId: String(oldUserId) },
          { _id: activeWalletId, userId: String(oldUserId) },
        ]),
      );
      transactionModel.countDocuments
        .mockResolvedValueOnce(0)
        .mockResolvedValueOnce(2);
      withdrawalModel.countDocuments
        .mockResolvedValueOnce(0)
        .mockResolvedValueOnce(0);
      consentLogModel.countDocuments.mockResolvedValue(7);
      auditLogModel.countDocuments.mockResolvedValue(42);
      reportModel.countDocuments.mockResolvedValue(3);
      holdModel.countDocuments.mockResolvedValue(2);

      const result = await service.runRetentionPurge({ dryRun: true });

      expect(result.dryRun).toBe(true);
      expect(result.usersAnonymized).toBe(4);
      expect(result.emptyWalletsPurged).toBe(1);
      expect(result.consentLogsPurged).toBe(7);
      expect(result.auditLogsPurged).toBe(42);
      expect(result.reportsPurged).toBe(3);
      expect(result.expiredHoldsPurged).toBe(2);

      // Assert zero destructive writes
      expect(userModel.updateOne).not.toHaveBeenCalled();
      expect(walletModel.deleteMany).not.toHaveBeenCalled();
      expect(consentLogModel.deleteMany).not.toHaveBeenCalled();
      expect(auditLogModel.deleteMany).not.toHaveBeenCalled();
      expect(reportModel.deleteMany).not.toHaveBeenCalled();
      expect(holdModel.deleteMany).not.toHaveBeenCalled();
    });

    it("executes all 6 retention purge steps on live run", async () => {
      const legacyUserId = new Types.ObjectId();
      const emptyWalletId = new Types.ObjectId();
      const oldReportId = new Types.ObjectId();

      userModel.find
        .mockReturnValueOnce(
          mockQuery([
            {
              _id: legacyUserId,
              name: "Old User",
              auth: { tokenVersion: 1 },
              deletedAt: new Date("2025-01-01T00:00:00Z"),
            },
          ]),
        )
        .mockReturnValueOnce(mockQuery([{ _id: legacyUserId }]));

      walletModel.find.mockReturnValue(
        mockQuery([{ _id: emptyWalletId, userId: String(legacyUserId) }]),
      );
      transactionModel.countDocuments.mockResolvedValue(0);
      withdrawalModel.countDocuments.mockResolvedValue(0);
      walletModel.deleteMany.mockResolvedValue({ deletedCount: 1 });
      consentLogModel.deleteMany.mockResolvedValue({ deletedCount: 5 });
      auditLogModel.deleteMany.mockResolvedValue({ deletedCount: 18 });
      reportModel.find.mockReturnValue(mockQuery([{ _id: oldReportId }]));
      reportModel.deleteMany.mockResolvedValue({ deletedCount: 1 });
      holdModel.deleteMany.mockResolvedValue({ deletedCount: 3 });

      const result = await service.runRetentionPurge({ dryRun: false });

      expect(result.dryRun).toBe(false);
      expect(result.usersAnonymized).toBe(1);
      expect(result.emptyWalletsPurged).toBe(1);
      expect(result.consentLogsPurged).toBe(5);
      expect(result.auditLogsPurged).toBe(18);
      expect(result.reportsPurged).toBe(1);
      expect(result.expiredHoldsPurged).toBe(3);

      expect(consentLogModel.deleteMany).toHaveBeenCalledWith({
        expiresAt: { $lte: expect.any(Date) },
      });
      expect(reportReplyModel.deleteMany).toHaveBeenCalledWith({
        reportId: { $in: [String(oldReportId)] },
      });
      expect(auditLogModel.deleteMany).toHaveBeenCalledTimes(1);
      expect(holdModel.deleteMany).toHaveBeenCalledTimes(1);
    });
  });

  describe("msUntilNextIstRun", () => {
    it("schedules same-day 02:00 AM IST when current time is 01:00 AM IST", () => {
      // 01:00 AM IST = 19:30 UTC previous day
      const now = new Date("2026-12-15T19:30:00.000Z");
      expect(msUntilNextIstRun(now)).toBe(60 * 60 * 1000);
    });

    it("schedules next-day 02:00 AM IST when current time is 03:00 AM IST", () => {
      // 03:00 AM IST = 21:30 UTC previous day
      const now = new Date("2026-12-15T21:30:00.000Z");
      expect(msUntilNextIstRun(now)).toBe(23 * 60 * 60 * 1000);
    });
  });
});

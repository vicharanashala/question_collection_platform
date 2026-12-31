import { request } from '@/services/http'

// ─── Data Retention & Account Erasure (DPDP Act 2023) ──────────────────────

export interface DeletionEligibilityResponse {
  eligible: boolean;
  blockedReason: string | null;
  pendingWithdrawalsCount: number;
  walletBalance: number;
  questionsCount: number;
  agriEntitiesCount: number;
  retentionDays: number;
}

export interface AccountErasureResponse {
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
  nextScheduledRunAt: string | null;
}

export interface RetentionPurgeResponse {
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

export const accountDeletionApi = {
  checkEligibility: () =>
    request<DeletionEligibilityResponse>(
      "/users/me/deletion-eligibility",
      {},
      false,
    ),

  deleteMyAccount: (body: { confirmationText: string; reason?: string }) =>
    request<AccountErasureResponse>(
      "/users/me/delete-account",
      { method: "POST", body: JSON.stringify(body) },
      false,
    ),
};

export const dataRetentionApi = {
  getSummary: () =>
    request<RetentionSummaryResponse>("/admin/data-retention/summary", {}, false),

  runPurge: (dryRun = false) =>
    request<RetentionPurgeResponse>(
      "/admin/data-retention/run-purge",
      { method: "POST", body: JSON.stringify({ dryRun }) },
      false,
    ),
};

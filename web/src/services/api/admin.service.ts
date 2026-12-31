import type {
  AdminStats,
  ConfigItem,
  PaginatedResponse,
  Transaction,
  User,
  WalletSummary,
  WalletTotals,
  Withdrawal,
} from '@/types'
import { invalidateCache, request } from '@/services/http'

// ─── Admin API ─────────────────────────────────────────────────────────────

export interface UserStats {
  total: number;
  testers: number;
  anveshan: number;
  nonAnveshan: number;
  activeToday?: number;
  awaitingVerification?: number;
  suspendedOrBanned?: number;
  totalGrowthPercent?: number;
  activeTodayGrowthPercent?: number;
}

export const adminApi = {
  getStats: () => request<AdminStats>("/admin/stats", {}, true),

  getSidebarCounts: () =>
    request<import("@/types").SidebarCounts>("/admin/sidebar-counts", {}, false),

  getWithdrawalsSummary: () =>
    request<import("@/types").WithdrawalsSummary>("/admin/withdrawals/summary", {}, false),

  getUsers: (params = {} as Record<string, string | number | undefined>) => {
    const p = Object.fromEntries(
      Object.entries(params).filter(([, v]) => v !== undefined),
    ) as Record<string, string>;
    const qs = new URLSearchParams(p).toString();
    return request<
      PaginatedResponse<
        User & {
          isActive: boolean;
          lastActivityAt: string | null;
          session?: {
            browser: string | null;
            os: string | null;
            device: string | null;
          };
        }
      >
    >(`/admin/users${qs ? `?${qs}` : ""}`, {}, false);
  },

  getUserStats: (params = {} as { fromDate?: string; toDate?: string }) => {
    const p = Object.fromEntries(
      Object.entries(params).filter(([, v]) => v),
    ) as Record<string, string>;
    const qs = new URLSearchParams(p).toString();
    return request<UserStats>(`/admin/users/stats${qs ? `?${qs}` : ""}`, {}, false);
  },

  getUserDetail: (userId: string | undefined) =>
    request<import("@/types").UserDetailResponse>(`/admin/users/${userId}`, {}, false),

  updateUser: (
    userId: string,
    body: {
      name?: string;
      email?: string;
      category?: string;
      state?: string;
      district?: string;
      block?: string;
      village?: string;
      languagePreference?: string;
      farmSize?: string;
    },
  ) =>
    request<import("@/types").UserDetailResponse>(
      `/admin/users/${userId}`,
      {
        method: "PATCH",
        body: JSON.stringify(body),
      },
      false,
    ).finally(() => invalidateCache("/admin/users")),

  getAnveshanUserDetail: (userId: string | undefined) =>
    request<import("@/types").AnveshanUserDetail>(
      `/admin/users/${userId}/anveshan`,
      {},
      false,
    ),

  verifyUser: (userId: string) =>
    request<{ message: string }>(
      `/admin/users/${userId}/verify`,
      { method: "POST" },
      false,
    ).finally(() => invalidateCache("/api/admin")),

  rejectUser: (userId: string, reason: string) =>
    request<{
      success: boolean;
      userId: string;
      newStatus: string;
      rejectionReason: string;
    }>(
      `/admin/users/${userId}/reject`,
      {
        method: "POST",
        body: JSON.stringify({ reason }),
      },
      false,
    ).finally(() => invalidateCache("/api/admin")),

  suspendUser: (
    userId: string,
    body: {
      action: "suspend" | "ban";
      reason: string;
      suspendedUntil?: string;
    },
  ) =>
    request<{ message: string }>(
      `/admin/users/${userId}/suspend`,
      {
        method: "POST",
        body: JSON.stringify(body),
      },
      false,
    ).finally(() => invalidateCache("/api/admin")),

  unsuspendUser: (userId: string) =>
    request<{ message: string }>(
      `/admin/users/${userId}/unsuspend`,
      { method: "POST" },
      false,
    ).finally(() => invalidateCache("/api/admin")),

  deleteUser: (userId: string) =>
    request<{
      message: string;
      userId?: string;
      referenceId?: string;
    }>(`/admin/delete-user/${userId}`, { method: "POST" }, false).finally(() =>
      invalidateCache("/api/admin"),
    ),

  getUserSession: (userId: string) =>
    request<import("@/types").UserSession>(
      `/admin/users/${userId}/session`,
      { method: "GET" },
      false, // never cache: the button must reflect the live session
    ),

  revokeUserSession: (userId: string) =>
    request<{ revoked: boolean; message: string }>(
      `/admin/users/${userId}/revoke-session`,
      { method: "POST" },
      false,
    ).finally(() => invalidateCache("/api/admin")),

  createUser: (body: {
    name: string;
    isUserCreatedBySuperAdmin?: boolean;
    profileCreatedByAdminCompleted?: boolean;
    mobileNumber: string;
    role: string;
    category?: string;
  }) =>
    request<{ message: string; user: User }>(
      "/admin/users",
      { method: "POST", body: JSON.stringify(body) },
      false,
    ).finally(() => invalidateCache("/api/admin")),

  getConfig: () => request<{ items: ConfigItem[] }>("/admin/config"),

  updateConfig: (body: { key: string; value: number }) =>
    request<{ message: string }>(
      "/admin/config",
      { method: "PATCH", body: JSON.stringify(body) },
      false,
    ).finally(() => invalidateCache("/api/admin")),

  getWithdrawalWithTransactions: (id: string) =>
    request<{
      id: string;
      amount: number;
      payoutMethod: string;
      status: string;
      orderId: string | null;
      createdAt: string;
      processedAt: string | null;
      rejectionReason: string | null;
      failureReason: string | null;
      user: { id: string; name: string; mobileNumber: string } | null;
      transactions: {
        id: string;
        type: string;
        amount: number;
        status: string;
        rejectionReason: string | null;
        description: string;
        source: string;
        createdAt: string;
      }[];
      paymentLogs: {
        id: string;
        orderId: string;
        pinelabsTransactionId: string | null;
        razorpayPayoutId: string | null;
        status: string;
        errorCode: string | null;
        errorMessage: string | null;
        rawResponse: Record<string, unknown> | null;
        attemptedAt: string;
      }[];
    }>(`/admin/withdrawals/${id}`, {}, false),

  listWithdrawals: (
    params: Record<string, string | number | undefined> = {},
  ) => {
    const p = Object.fromEntries(
      Object.entries(params).filter(([, v]) => v !== undefined),
    ) as Record<string, string>;
    const qs = new URLSearchParams(p).toString();
    return request<PaginatedResponse<Withdrawal>>(
      `/admin/withdrawals${qs ? `?${qs}` : ""}`,
      {},
      false, // bypass cache — withdrawal state changes frequently and must reflect immediately
    );
  },

  processWithdrawal: (
    id: string,
    body: { action: "approve" | "reject"; rejectionReason?: string },
  ) =>
    request<{
      success: boolean;
      action: string;
      withdrawalId: string;
      status: string;
      paymentFailed?: boolean;
      errorCode?: string;
      errorMessage?: string;
    }>(
      `/admin/withdrawals/${id}/process`,
      {
        method: "POST",
        body: JSON.stringify(body),
      },
      false,
    ).finally(() => invalidateCache("/api/admin")),

  markWithdrawalFailed: (id: string, reason: string) =>
    request<{ success: boolean; withdrawalId: string; status: string }>(
      `/admin/withdrawals/${id}/fail`,
      { method: "POST", body: JSON.stringify({ reason }) },
      false,
    ).finally(() => invalidateCache("/api/admin")),

  retryWithdrawal: (id: string) =>
    request<{ success: boolean; withdrawalId: string; status: string }>(
      `/admin/withdrawals/${id}/retry`,
      { method: "POST" },
      false,
    ).finally(() => invalidateCache("/api/admin")),

  retryFailedWithdrawal: (id: string) =>
    request<{
      success: boolean;
      withdrawalId: string;
      status: string;
      paymentFailed?: boolean;
      errorCode?: string | null;
      errorMessage?: string | null;
    }>(
      `/admin/withdrawals/${id}/retry-refund`,
      { method: "POST" },
      false,
    ).finally(() => invalidateCache("/api/admin")),

  updateWithdrawalFailureReason: (id: string, reason: string) =>
    request<{ success: boolean; withdrawalId: string }>(
      `/admin/withdrawals/${id}/failure-reason`,
      { method: "PATCH", body: JSON.stringify({ reason }) },
      false,
    ).finally(() => invalidateCache("/api/admin")),

  // ─── Wallet management ──────────────────────────────────────────────────────
  getWallets: (params: Record<string, string | number | undefined> = {}) => {
    const p = Object.fromEntries(
      Object.entries(params).filter(([, v]) => v !== undefined),
    ) as Record<string, string>;
    const qs = new URLSearchParams(p).toString();
    return request<PaginatedResponse<WalletSummary>>(
      `/admin/wallets${qs ? `?${qs}` : ""}`,
    );
  },

  getWalletsSummary: (params: Record<string, string | undefined> = {}) => {
    const p = Object.fromEntries(
      Object.entries(params).filter(([, v]) => v !== undefined),
    ) as Record<string, string>;
    const qs = new URLSearchParams(p).toString();
    return request<WalletTotals>(
      `/admin/wallets/summary${qs ? `?${qs}` : ""}`,
    );
  },

  getUserWallet: (userId: string) =>
    request<{
      id: string;
      balance: number;
      totalEarned: number;
      totalWithdrawn: number;
    }>(`/admin/wallets/user/${userId}`),

  getUserTransactions: (
    userId: string,
    params: Record<string, string | number | undefined> = {},
  ) => {
    const p = Object.fromEntries(
      Object.entries(params).filter(([, v]) => v !== undefined),
    ) as Record<string, string>;
    const qs = new URLSearchParams(p).toString();
    return request<{
      items: Transaction[];
      total: number;
      summary: {
        totalTransactions: number;
        totalCredits: number;
        totalDebits: number;
        withdrawalTransactions: number;
      };
    }>(`/admin/wallets/user/${userId}/transactions${qs ? `?${qs}` : ""}`);
  },

  getUserWithdrawals: (
    userId: string,
    params: Record<string, string | number | undefined> = {},
  ) => {
    const p = Object.fromEntries(
      Object.entries(params).filter(([, v]) => v !== undefined),
    ) as Record<string, string>;
    const qs = new URLSearchParams(p).toString();
    return request<PaginatedResponse<Withdrawal>>(
      `/admin/wallets/user/${userId}/withdrawals${qs ? `?${qs}` : ""}`,
    );
  },

  adjustWallet: (
    userId: string,
    body: { amount: number; reason: string; description?: string },
  ) =>
    request<{ message: string; newBalance: number }>(
      `/admin/wallets/adjust`,
      {
        method: "POST",
        body: JSON.stringify({ userId, ...body }),
      },
      false,
    ).finally(() => invalidateCache("/api/admin")),

  getFinancialSummary: (
    params: Record<string, string | number | undefined> = {},
  ) => {
    const p = Object.fromEntries(
      Object.entries(params).filter(([, v]) => v !== undefined),
    ) as Record<string, string>;
    const qs = new URLSearchParams(p).toString();
    return request<import("@/types").FinancialSummaryResponse>(
      `/admin/analytics/financial-summary${qs ? `?${qs}` : ""}`,
    );
  },
};

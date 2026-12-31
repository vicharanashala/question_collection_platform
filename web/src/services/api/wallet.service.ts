import type {
  PaymentDetail,
  Transaction,
} from '@/types'
import { invalidateCache, request } from '@/services/http'

// ─── Wallet API (public-user dashboard) ────────────────────────────────────

export const walletApi = {
  /** Wallet balance for the authenticated user. */
  getBalance: () =>
    request<{
      balance: number;
      pending: number;
      totalEarned: number;
      currency: string;
    }>("/wallets/me", {}, false),

  /** Current reward tier (1/5/10 rupees per approved question). */
  getRewardTier: (approvedCount?: number) => {
    const qs = approvedCount != null ? `?approvedCount=${approvedCount}` : "";
    return request<{ tier: number; reward: number; nextTierAt: number | null }>(
      `/wallets/me/tier${qs}`,
      {},
      false,
    );
  },

  /** Recent wallet transactions for the authenticated user. */
  // getTransactions: (params: { page?: number; limit?: number } = {}) => {
  //   const qs = new URLSearchParams(
  //     Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined)) as Record<string, string>,
  //   ).toString()
  //   return request<{ transactions: Transaction[]; total: number }>(
  //     `/wallets/me/transactions${qs ? `?${qs}` : ''}`,
  //     {},
  //     false,
  //   )
  // },

  getTransactions: (params: { page?: number; limit?: number } = {}) => {
    const qs = new URLSearchParams(
      Object.entries(params)
        .filter(([, v]) => v !== undefined)
        .map(([key, value]) => [key, String(value)]),
    ).toString();

    return request<{ transactions: Transaction[]; total: number }>(
      `/wallets/me/transactions${qs ? `?${qs}` : ""}`,
      {},
      false,
    );
  },

  /** Wallet configuration (min withdrawal amount, razorpay key id, …). */
  getWalletConfig: () =>
    request<{ minWithdrawalAmount: number; razorpayKeyId: string }>(
      "/wallets/me/config",
      {},
      false,
    ),

  /** Payout methods (UPI / bank) saved by the authenticated user. */
  getPaymentDetails: () =>
    request<PaymentDetail[]>("/wallets/payment-details", {}, false),

  /** Request a withdrawal of `amount` to a previously verified payment method. */
  withdraw: (data: { amount: number; paymentDetailId: string }) =>
    request<{ id: string; status: string; amount: number }>(
      "/wallets/withdraw",
      { method: "POST", body: JSON.stringify(data) },
      false,
    ).finally(() => invalidateCache("/api/wallets")),

  /** Add a new payout method (UPI or bank). Initiates ₹1 micro-transaction
   *  verification on the backend; the native Razorpay SDK is required to
   *  complete verification, which is not available in the web app. */
  addPaymentDetail: (data: {
    payoutMethod: "upi" | "bank_transfer";
    upiId?: string;
    accountNumber?: string;
    confirmAccountNumber?: string;
    ifsc?: string;
    accountHolderName?: string;
    bankName?: string;
  }) =>
    request<{
      id: string;
      status: "pending" | "in_progress" | "verified" | "failed";
      message: string;
    }>(
      "/wallets/payment-details",
      { method: "POST", body: JSON.stringify(data) },
      false,
    ),

  /** Delete a saved payout method (only allowed for non-verified details). */
  deletePaymentDetail: (id: string) =>
    request<{ success: true }>(
      `/wallets/payment-details/${id}`,
      { method: "DELETE" },
      false,
    ),
};

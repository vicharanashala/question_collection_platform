import type { AuthUser } from '@/types'
import {
  request,
  getRegistrationToken,
  OTP_REQUEST_TIMEOUT_MS,
} from '@/services/http'

// ─── Auth API ──────────────────────────────────────────────────────────────
// NOTE: Backend response shapes
//   requestOtp    → { message: string }
//   verifyOtp     → { tokens: { accessToken, refreshToken, expiresIn }, user: PublicUser }
//                  OR { requiresRegistration: true, tempToken: string, role: UserRole }
//   refreshTokens → { accessToken, refreshToken, expiresIn }
//   me            → { user: PublicUser }

export const userApi = {
  // Re-fetches the user's Anveshan record and updates changed profile fields.
  refreshFromAnveshan: () =>
    request<{ updatedFields: string[] }>(
      "/users/me/anveshan/refresh",
      { method: "POST" },
      false,
    ),
};

// Returned by verify-otp and by the email login fallback, which share one login flow.
interface VerifyOtpResponse {
  anveshanPhaseInfo: {
    isAnveshanUser: true;
    currentPhase: string;
    requiredPhase: string;
    eligible: boolean;
    questionProgressPercent?: number;
  };
  tokens?: { accessToken: string; refreshToken: string; expiresIn: number };
  user?: AuthUser;
  requiresRegistration?: boolean;
  tempToken?: string;
  role?: string;
}

export const authApi = {
  previewEmailLoginFallback: (mobileNumber: string) =>
    request<{ maskedEmail: string }>(
      "/auth/preview-email-login-fallback",
      { method: "POST", body: JSON.stringify({ mobileNumber }) },
      false,
    ),

  requestEmailLoginFallback: (mobileNumber: string) =>
    request<{ message: string; maskedEmail: string }>(
      "/auth/request-email-login-fallback",
      { method: "POST", body: JSON.stringify({ mobileNumber }) },
      false,
      OTP_REQUEST_TIMEOUT_MS,
    ),

  verifyEmailLoginFallback: (mobileNumber: string, otp: string) =>
    request<VerifyOtpResponse>(
      "/auth/verify-email-login-fallback",
      { method: "POST", body: JSON.stringify({ mobileNumber, otp }) },
      false,
    ),

  requestEmailOtp: (email: string) =>
    request<{ message: string }>(
      "/auth/sync-email",
      {
        method: "POST",
        body: JSON.stringify({ email }),
      },
      false,
      OTP_REQUEST_TIMEOUT_MS,
    ),

  verifyEmailOtp: (email: string, otp: string) =>
    request<{ message: string }>(
      "/auth/verify-email-otp",
      {
        method: "POST",
        body: JSON.stringify({ email, otp }),
      },
      false,
    ),

  requestRegistrationEmailOtp: (email: string, tempToken?: string) => {
    const regToken = tempToken || getRegistrationToken();
    return request<{ message: string }>(
      "/auth/register/request-email-otp",
      {
        method: "POST",
        headers: regToken ? { Authorization: `Bearer ${regToken}` } : {},
        body: JSON.stringify({ email }),
      },
      false,
      OTP_REQUEST_TIMEOUT_MS,
    );
  },

  verifyRegistrationEmailOtp: (
    email: string,
    otp: string,
    tempToken?: string,
  ) => {
    const regToken = tempToken || getRegistrationToken();
    return request<{ message: string; email: string }>(
      "/auth/register/verify-email-otp",
      {
        method: "POST",
        headers: regToken ? { Authorization: `Bearer ${regToken}` } : {},
        body: JSON.stringify({ email, otp }),
      },
      false,
    );
  },

  requestOtp: (mobileNumber: string, isWeb = false) => {
    return request<{ message: string; otp?: string }>(
      "/auth/request-otp",
      {
        method: "POST",
        body: JSON.stringify({
          mobileNumber,
          ...(isWeb ? { client: "web" } : {}),
        }),
      },
      false,
      OTP_REQUEST_TIMEOUT_MS,
    );
  },

  verifyOtp: (mobileNumber: string, otp: string) =>
    request<VerifyOtpResponse>(
      "/auth/verify-otp",
      {
        method: "POST",
        body: JSON.stringify({ mobileNumber, otp }),
      },
      false,
    ),

  refreshTokens: (refreshToken: string) =>
    request<{ accessToken: string; refreshToken: string; expiresIn: number }>(
      "/auth/refresh",
      {
        method: "POST",
        body: JSON.stringify({ refreshToken }),
      },
      false,
    ),

  me: () =>
    // Never cache me() — it is the authoritative source of current user state including locks
    request<{ user: AuthUser }>("/auth/me", {}, false),

  updateMe: (body: {
    name?: string;
    username?: string;
    age?: number | null;
    gender?: string | null;
    state?: string | null;
    district?: string | null;
    block?: string | null;
    village?: string | null;
    kvk?: string | null;
    farmSize?: string | null;
    cropType?: string | null;
    courseName?: string | null;
    collegeName?: string | null;
    universityName?: string | null;
    organisationType?: string | null;
    organizationName?: string | null;
    organizationRole?: string | null;
    numberOfFarmers?: number | null;
    organizationState?: string[] | null;
    organizationDistrict?: string | null;
    organizationBlock?: string | null;
    organizationVillage?: string | null;
    season?: string | null;
    languagePreference?: string | null;
    consentGiven?: boolean;
    crops?: string[] | null;
    profileCreatedByAdminCompleted?: boolean;
    resubmitForApproval?: boolean;
  }) =>
    request<{ user: AuthUser }>(
      "/auth/me",
      {
        method: "PATCH",
        body: JSON.stringify(body),
      },
      false,
    ),

  /**
   * Complete new-user registration. Called AFTER `verifyOtp` returned
   * `{ requiresRegistration: true, tempToken, role }`. The endpoint is
   * public — the backend identifies the user by `mobileNumber` (no JWT
   * required for this call).
   *
   * On success returns `{ tokens, user }` — the wizard should immediately
   * `login()` so the public user is authenticated.
   */
  register: (body: {
    mobileNumber: string;
    email?: string;
    name: string;
    username: string;
    category: string;
    state: string;
    district: string;
    block?: string;
    village?: string;
    kvk?: string;
    age?: number;
    gender?: string;
    farmSize?: string;
    cropType?: string;
    courseName?: string;
    collegeName?: string;
    universityName?: string;
    organisationType?: string;
    organizationName?: string;
    organizationRole?: string;
    numberOfFarmers?: number;
    organizationState?: string;
    organizationDistrict?: string;
    organizationBlock?: string;
    organizationVillage?: string;
    season?: string;
    volunteerCropType?: string;
    languagePreference: string;
    consentGiven: boolean;
  }, tempToken?: string) => {
    const regToken = tempToken || getRegistrationToken();
    return request<{
      tokens: { accessToken: string; refreshToken: string; expiresIn: number };
      user: AuthUser;
    }>(
      "/auth/register",
      {
        method: "POST",
        headers: regToken ? { Authorization: `Bearer ${regToken}` } : {},
        body: JSON.stringify(body),
      },
      false,
    );
  },

  /** Check whether a username is available. */
  checkUsername: (username: string) =>
    request<{
      username: string;
      available: boolean;
      suggestions: string[];
    }>(
      `/auth/check-username?username=${encodeURIComponent(username)}`,
      {},
      false,
    ),

  getCrops: () => request("/auth/get-crops", {}, false),

  /** Suggest N available usernames based on a base string. */
  suggestUsernames: (base: string, limit = 5) =>
    request<{ suggestions: string[] }>(
      `/auth/suggest-usernames?base=${encodeURIComponent(base)}&limit=${limit}`,
      {},
      false,
    ),
};

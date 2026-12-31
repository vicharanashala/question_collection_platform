import { request } from '@/services/http'

// ─── Leaderboard API ────────────────────────────────────────────────────────

export const leaderboardApi = {
  getLeaderboard: (params: { limit?: number; offset?: number } = {}) => {
    const sp = new URLSearchParams();
    if (params.limit !== undefined) sp.set("limit", String(params.limit));
    if (params.offset !== undefined) sp.set("offset", String(params.offset));
    const qs = sp.toString();
    return request<import("@/types").LeaderboardResponse>(
      `/users/me/leaderboard${qs ? `?${qs}` : ""}`,
    );
  },
};

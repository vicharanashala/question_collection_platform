import type {
  CuratorReviewerStats,
  CuratorStats,
  PaginatedResponse,
  Question,
} from '@/types'
import { invalidateCache, request } from '@/services/http'

// ─── Curator API ───────────────────────────────────────────────────────────

export const curatorApi = {
  getCuratorStats: (params?: {
    fromDate?: string
    toDate?: string
    state?: string
    cropType?: string
  }) => {
    const qs = new URLSearchParams()
    Object.entries(params ?? {}).forEach(([k, v]) => {
      if (v) qs.set(k, v)
    })
    const suffix = qs.toString() ? `?${qs}` : ''
    return request<CuratorStats>(`/curator/stats${suffix}`)
  },

  getMyStats: (userId: string) =>
    request<CuratorReviewerStats>(
      `/curator/my-stats?userId=${encodeURIComponent(userId)}`,
    ),

  getReviewQueue: (
    params = {} as Record<string, string | string[] | number | undefined>,
  ) => {
    // Backend expects status as an array: ?status[]=pending&status[]=held
    const sp = new URLSearchParams()
    for (const [k, v] of Object.entries(params)) {
      if (v === undefined) continue
      const key = k
      if (Array.isArray(v)) {
        v.forEach((val) => {
          if (val !== undefined) sp.append(key, val)
        })
      } else {
        sp.set(key, String(v))
      }
    }
    const qs = sp.toString()
    return request<
      PaginatedResponse<Question> & {
        oldestPendingAt?: string | null
        oldestPendingHours?: number
      }
    >(`/admin/questions/queue${qs ? `?${qs}` : ''}`, {}, false)
  },

  getQuestion: (id: string) => request<Question>(`/admin/questions/${id}`),

  checkDuplicate: (id: string) =>
    request<{
      isDuplicate: boolean
      matchedQuestion?: string
      matchedAnswer?: string | null
      similarityScore?: number | null
      matchedUserName?: string | null
      matchedCrop?: string | null
      matchedStatus?: string | null
      matchedReviewedAt?: string | null
      matchedReviewerName?: string | null
    }>(`/admin/questions/${id}/check-duplicate`, { method: 'POST' }),

  reviewQuestion: (
    id: string,
    body: {
      action: 'approve' | 'reject' | 'hold'
      reason?: string
      heldReason?: string
    },
  ) =>
    request<{
      message?: string
      success: boolean
      action: string
      rewardCredited?: number
      newBalance?: number
      rejectionReason?: string
      heldReason?: string
    }>(
      `/admin/questions/${id}/review`,
      {
        method: 'POST',
        body: JSON.stringify(body),
      },
      false,
    ).finally(() => invalidateCache('/api/admin')),
}

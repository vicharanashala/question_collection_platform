import type {
  AnalyticsDashboard,
  ExportParams,
  QuestionAnalytics,
  RewardAnalytics,
  UserAnalytics,
} from '@/types'
import { downloadFile, request } from '@/services/http'

// ─── Analytics API ───────────────────────────────────────────────────────────

function buildQS(p: Record<string, string | number | undefined>): string {
  const sp = new URLSearchParams()
  for (const [k, v] of Object.entries(p)) {
    if (v !== undefined) sp.set(k, String(v))
  }
  return sp.toString()
}

export const analyticsApi = {
  getDashboard: (params: Record<string, string | number | undefined> = {}) => {
    const qs = buildQS(params)
    return request<AnalyticsDashboard>(
      `/analytics/dashboard${qs ? `?${qs}` : ''}`,
    )
  },

  getUserAnalytics: (
    params: Record<string, string | number | undefined> = {},
  ) => {
    const qs = buildQS(params)
    return request<UserAnalytics>(`/analytics/users${qs ? `?${qs}` : ''}`)
  },

  getQuestionAnalytics: (
    params: Record<string, string | number | undefined> = {},
  ) => {
    const qs = buildQS(params)
    return request<QuestionAnalytics>(
      `/analytics/questions${qs ? `?${qs}` : ''}`,
    )
  },

  getRewardAnalytics: (
    params: Record<string, string | number | undefined> = {},
  ) => {
    const qs = buildQS(params)
    return request<RewardAnalytics>(`/analytics/rewards${qs ? `?${qs}` : ''}`)
  },

  downloadCSV: (
    params: ExportParams,
    filename = `export_${Date.now()}.csv`,
  ) => {
    const p = Object.fromEntries(
      Object.entries(params).filter(([, v]) => v !== undefined),
    ) as Record<string, string>
    const qs = new URLSearchParams(p).toString()
    return downloadFile(`/export/csv${qs ? `?${qs}` : ''}`, filename)
  },

  downloadExcel: (
    params: ExportParams,
    filename = `export_${Date.now()}.xlsx`,
  ) => {
    const p = Object.fromEntries(
      Object.entries(params).filter(([, v]) => v !== undefined),
    ) as Record<string, string>
    const qs = new URLSearchParams(p).toString()
    return downloadFile(`/export/excel${qs ? `?${qs}` : ''}`, filename)
  },
}

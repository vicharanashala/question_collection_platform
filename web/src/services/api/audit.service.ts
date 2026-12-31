import type { AuditLogQuery, AuditLogsResponse } from '@/types'
import { request } from '@/services/http'

// ─── Audit API (Task 19) ────────────────────────────────────────────────────────

function buildAuditQS(p: AuditLogQuery): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(p)) {
    if (v === undefined) continue;
    if (Array.isArray(v)) {
      v.forEach((val) => sp.append(k, val));
    } else {
      sp.set(k, String(v));
    }
  }
  return sp.toString();
}

export const auditApi = {
  getAuditLogs: (params: AuditLogQuery = {}) => {
    const qs = buildAuditQS(params);
    return request<AuditLogsResponse>(
      `/audit-logs${qs ? `?${qs}` : ""}`,
      {},
      false,
    );
  },
};

import { useState, useEffect, useCallback, useMemo } from 'react'
import { auditApi, curatorApi, distributor, adminApi, getErrorMessage } from '@/services/api'
import { useAuth } from '@/stores/AuthContext'
import { useDebouncedValue } from '@/hooks/ui/useDebouncedValue'
import { InlineSelectPill, TagPill, AdminPagination } from '@/components/admin/AdminUi'
import { formatINR, formatNumber } from '@/lib/utils'
import { Search, Download, ChevronDown, ChevronUp } from 'lucide-react'
import { toast } from 'sonner'
import type {
  AuditLogEntry,
  CuratorReviewerStats,
  DistributorStats,
  FinancialSummaryResponse,
} from '@/types'

const ROLE_OPTIONS = [
  { value: '', label: 'All roles' },
  { value: 'super_admin', label: 'Super admin' },
  { value: 'admin', label: 'Admin' },
  { value: 'curator', label: 'Curator' },
  { value: 'finance', label: 'Finance' },
  { value: 'distributor', label: 'Distributor' },
]

const ACTION_OPTIONS = [
  { value: '', label: 'All actions' },
  { value: 'config_updated', label: 'Setting updated' },
  { value: 'question_approved', label: 'Question approved' },
  { value: 'question_rejected', label: 'Question rejected' },
  { value: 'question_held', label: 'Question put on hold' },
  { value: 'question_distributed', label: 'Questions distributed' },
  { value: 'user_verified', label: 'User verified' },
  { value: 'user_suspended', label: 'User suspended' },
  { value: 'user_banned', label: 'User banned' },
  { value: 'user_updated', label: 'User edited' },
  { value: 'wallet_adjusted', label: 'Wallet adjusted' },
  { value: 'withdrawal_processed', label: 'Withdrawal paid' },
  { value: 'withdrawal_rejected', label: 'Withdrawal rejected' },
  { value: 'legal_doc_published', label: 'Policy published' },
]

const DATE_OPTIONS = [
  { value: 'all', label: 'All time' },
  { value: 'today', label: 'Today' },
  { value: 'week', label: 'This week' },
  { value: '30d', label: 'Last 30 days' },
]

function initials(name?: string | null): string {
  const src = (name || 'SY').trim()
  const parts = src.split(/\s+/)
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase()
}

function prettifyAction(action: string): string {
  return (action || 'action')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
}

function shortDateTime(iso?: string | null): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) + ', ' +
    d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false })
}

function formatDuration(minutes?: number | null): string {
  if (minutes == null || !Number.isFinite(minutes) || minutes <= 0) return '—'
  const totalSec = Math.round(minutes * 60)
  const mins = Math.floor(totalSec / 60)
  const secs = totalSec % 60
  if (mins >= 60) return `${Math.floor(mins / 60)}h ${mins % 60}m`
  return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`
}

function summarizeContext(entry: AuditLogEntry): { entity: string; detail: string } {
  const ctx = (entry.context ?? {}) as Record<string, unknown>
  const entity = String(
    ctx.key || ctx.questionId || ctx.userId || ctx.reportId || ctx.withdrawalId || '—',
  )
  const parts: string[] = []
  if (ctx.reason) parts.push(String(ctx.reason))
  if (ctx.amount != null) parts.push(`₹${ctx.amount}`)
  if (ctx.role) parts.push(String(ctx.role))
  if (ctx.name) parts.push(String(ctx.name))
  const after = (entry.changes?.after ?? {}) as Record<string, unknown>
  if (parts.length === 0 && Object.keys(after).length > 0) {
    parts.push(
      Object.entries(after)
        .slice(0, 2)
        .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : String(v)}`)
        .join(' · '),
    )
  }
  return {
    entity: entity.length > 18 ? `${entity.slice(0, 8)}…${entity.slice(-4)}` : entity,
    detail: parts.join(' · ') || entry.outcome?.status || '—',
  }
}

function getDateRange(key: string): { fromDate?: string; toDate?: string } {
  if (key === 'all') return {}
  const now = new Date()
  const from = new Date(now)
  if (key === 'today') {
    from.setHours(0, 0, 0, 0)
  } else if (key === 'week') {
    from.setDate(from.getDate() - 7)
  } else if (key === '30d') {
    from.setDate(from.getDate() - 30)
  }
  return { fromDate: from.toISOString(), toDate: now.toISOString() }
}

export function AuditLogsPage() {
  const { user } = useAuth()
  const role = user?.role
  const isMyActivity = role === 'curator' || role === 'finance' || role === 'distributor'

  const [logs, setLogs] = useState<AuditLogEntry[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [expandedId, setExpandedId] = useState<string | null>(null)

  const [search, setSearch] = useState('')
  const [roleFilter, setRoleFilter] = useState('')
  const [actionFilter, setActionFilter] = useState('')
  const [dateFilter, setDateFilter] = useState(isMyActivity ? 'week' : 'all')

  // Role-specific KPI state for My activity
  const [curatorStats, setCuratorStats] = useState<CuratorReviewerStats | null>(null)
  const [distStats, setDistStats] = useState<DistributorStats | null>(null)
  const [finSummary, setFinSummary] = useState<FinancialSummaryResponse | null>(null)

  const limit = isMyActivity ? 8 : 10
  const debouncedSearch = useDebouncedValue(search, 350)

  useEffect(() => {
    if (!isMyActivity || !user?.id) return
    if (role === 'curator') {
      curatorApi.getMyStats(user.id).then(setCuratorStats).catch(() => { /* ignore */ })
    } else if (role === 'distributor') {
      distributor.getStats().then(setDistStats).catch(() => { /* ignore */ })
    } else if (role === 'finance') {
      adminApi.getFinancialSummary({ days: 7 }).then(setFinSummary).catch(() => { /* ignore */ })
    }
  }, [isMyActivity, role, user?.id])

  const loadLogs = useCallback(() => {
    setLoading(true)
    const { fromDate, toDate } = getDateRange(dateFilter)
    auditApi
      .getAuditLogs({
        page,
        limit,
        sortBy: 'createdAt',
        sortOrder: 'DESC',
        search: debouncedSearch || undefined,
        role: !isMyActivity ? roleFilter || undefined : undefined,
        actionType: actionFilter || undefined,
        fromDate,
        toDate,
      })
      .then((res) => {
        setLogs(res.data)
        setTotal(res.total)
      })
      .catch((e) => toast.error(getErrorMessage(e, isMyActivity ? 'Failed to load activity' : 'Failed to load audit logs')))
      .finally(() => setLoading(false))
  }, [page, limit, debouncedSearch, roleFilter, actionFilter, dateFilter, isMyActivity])

  useEffect(() => {
    loadLogs()
  }, [loadLogs])

  const exportCsv = () => {
    const header = isMyActivity
      ? ['Time', 'Action', 'Entity', 'Details']
      : ['Time', 'Actor', 'Role', 'Action', 'Entity', 'Details', 'IP Address']
    const rows = logs.map((e) => {
      const { entity, detail } = summarizeContext(e)
      const cols = isMyActivity
        ? [shortDateTime(e.createdAt), prettifyAction(e.actionType), entity, detail]
        : [
            shortDateTime(e.createdAt),
            e.actor?.name || 'System',
            e.actor?.actorType || '',
            prettifyAction(e.actionType),
            entity,
            detail,
            e.resource?.ipAddress || '',
          ]
      return cols.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')
    })
    const blob = new Blob([[header.join(','), ...rows].join('\n')], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${isMyActivity ? 'my_activity' : 'audit_logs'}_${Date.now()}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const kpiCards = useMemo(() => {
    if (role === 'curator') {
      const w = curatorStats?.week
      const t = curatorStats?.today
      return [
        { label: 'Reviewed this week', value: formatNumber(w?.total ?? 0), sub: `${formatNumber(t?.total ?? 0)} today` },
        { label: 'Approval rate', value: `${w?.approvalRate ?? 0}%`, sub: `${formatNumber(w?.approved ?? 0)} approved` },
        { label: 'On hold', value: formatNumber(w?.held ?? 0), sub: 'revisit later' },
        {
          label: 'Avg time per question',
          value: formatDuration(t?.avgReviewTurnaroundMinutes ?? null),
          sub: 'reviewed today',
        },
      ]
    }
    if (role === 'finance') {
      return [
        {
          label: 'Paid this week',
          value: `₹${formatINR(finSummary?.completedWithdrawals?.amount ?? 0)}`,
          sub: `${formatNumber(finSummary?.completedWithdrawals?.count ?? 0)} withdrawals`,
        },
        {
          label: 'Pending payout',
          value: formatNumber(finSummary?.pendingWithdrawals?.count ?? 0),
          sub: `₹${formatINR(finSummary?.pendingWithdrawals?.amount ?? 0)} to pay`,
        },
        {
          label: 'Failed (7d)',
          value: formatNumber(finSummary?.failedWithdrawals?.count ?? 0),
          sub: `₹${formatINR(finSummary?.failedWithdrawals?.amount ?? 0)} refunded`,
        },
        {
          label: 'Actions logged',
          value: formatNumber(total),
          sub: 'in selected period',
        },
      ]
    }
    if (role === 'distributor') {
      const covered = distStats?.byState?.filter((s) => s.count > 0).length ?? 0
      const totalStates = distStats?.indianStatesTotal || 36
      return [
        {
          label: 'Distributed (30d)',
          value: formatNumber(distStats?.distributedByMe30d ?? 0),
          sub: 'question-state rows',
        },
        {
          label: 'States reached',
          value: `${covered} / ${totalStates}`,
          sub: 'all time coverage',
        },
        {
          label: 'Open queue',
          value: formatNumber(distStats?.openDistributions ?? 0),
          sub: 'awaiting distribution',
        },
        {
          label: 'Avg time in queue',
          value: distStats?.avgTimeToDistributeHours != null ? `${distStats.avgTimeToDistributeHours}h` : '—',
          sub: 'approval to distribution',
        },
      ]
    }
    return []
  }, [role, curatorStats, distStats, finSummary, total])

  const totalPages = Math.max(1, Math.ceil(total / limit))

  return (
    <div className="space-y-5">
      {/* Role-specific KPI row for My activity */}
      {isMyActivity && kpiCards.length > 0 && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {kpiCards.map((card) => (
            <div key={card.label} className="rounded-[14px] border border-[#DCE4DD] bg-white px-5 py-4">
              <p className="text-[13px] text-[#55605A]">{card.label}</p>
              <p className="font-heading mt-1.5 text-[28px] font-bold leading-tight text-[#14201A] tabular-nums">
                {card.value}
              </p>
              <p className="mt-1.5 text-[12px] text-[#6B746E]">{card.sub}</p>
            </div>
          ))}
        </div>
      )}

      <div className="overflow-hidden rounded-[14px] border border-[#DCE4DD] bg-white">
        {/* Toolbar */}
        <div className="flex flex-wrap items-center gap-2.5 px-5 py-4">
          <div className="relative w-full min-w-[200px] sm:w-[270px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B746E]" />
            <input
              type="search"
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1) }}
              placeholder={isMyActivity ? 'Search ID or detail' : 'Search actor, entity or detail'}
              className="h-9 w-full rounded-[10px] border border-[#DCE4DD] bg-white pl-9 pr-3 text-[13px] text-[#14201A] placeholder:text-[#8B958F] focus:border-[#00552F] focus:outline-none focus:ring-1 focus:ring-[#00552F]"
            />
          </div>

          {!isMyActivity && (
            <InlineSelectPill
              prefix="Role"
              value={roleFilter}
              onChange={(v) => { setRoleFilter(v); setPage(1) }}
              options={ROLE_OPTIONS}
              ariaLabel="Filter by actor role"
            />
          )}

          <InlineSelectPill
            prefix="Action"
            value={actionFilter}
            onChange={(v) => { setActionFilter(v); setPage(1) }}
            options={ACTION_OPTIONS}
            ariaLabel="Filter by action type"
          />

          <InlineSelectPill
            prefix="Date"
            value={dateFilter}
            onChange={(v) => { setDateFilter(v); setPage(1) }}
            options={DATE_OPTIONS}
            ariaLabel="Filter by date range"
          />

          <button
            type="button"
            onClick={exportCsv}
            disabled={logs.length === 0}
            className="ml-auto inline-flex h-9 items-center gap-2 rounded-[10px] border border-[#DCE4DD] bg-white px-3.5 text-[13px] font-semibold text-[#14201A] hover:bg-[#F1F5EE] disabled:opacity-50"
          >
            <Download className="h-4 w-4 text-[#3F4943]" />
            Export CSV
          </button>
        </div>

        {/* Table */}
        <div className="overflow-x-auto border-t border-[#EEF1EC]">
          <table className="w-full border-collapse text-[13.5px]">
            <thead>
              <tr className="border-b border-[#E6EBE5]">
                <th className="px-5 py-3 text-left text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6B746E]">Time</th>
                {!isMyActivity && (
                  <th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6B746E]">Actor</th>
                )}
                <th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6B746E]">Action</th>
                <th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6B746E]">Entity</th>
                <th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6B746E]">Details</th>
                {!isMyActivity && (
                  <th className="px-5 py-3 text-right text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6B746E]">IP address</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF1EC]">
              {loading ? (
                Array.from({ length: limit }).map((_, i) => (
                  <tr key={i}>
                    {Array.from({ length: isMyActivity ? 4 : 6 }).map((__, j) => (
                      <td key={j} className="px-4 py-3.5">
                        <div className="h-4 w-20 animate-pulse rounded bg-[#EDF1EB]" />
                      </td>
                    ))}
                  </tr>
                ))
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={isMyActivity ? 4 : 6} className="px-5 py-12 text-center text-[#6B746E]">
                    {isMyActivity ? 'No activity recorded for this period.' : 'No audit log entries match your filters.'}
                  </td>
                </tr>
              ) : (
                logs.map((entry) => {
                  const { entity, detail } = summarizeContext(entry)
                  const open = !isMyActivity && expandedId === entry.id
                  return (
                    <>
                      <tr
                        key={entry.id}
                        onClick={() => !isMyActivity && setExpandedId(open ? null : entry.id)}
                        className={isMyActivity ? 'transition-colors hover:bg-[#FAFBF9]' : 'cursor-pointer transition-colors hover:bg-[#FAFBF9]'}
                      >
                        <td className="whitespace-nowrap px-5 py-3.5 text-[12.5px] text-[#3F4943] tabular-nums">
                          {shortDateTime(entry.createdAt)}
                        </td>
                        {!isMyActivity && (
                          <td className="px-4 py-3.5">
                            <div className="flex items-center gap-2.5">
                              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#F1F5EE] text-[11px] font-bold text-[#14201A]">
                                {initials(entry.actor?.name)}
                              </div>
                              <div className="min-w-0">
                                <p className="truncate font-semibold text-[#14201A]">
                                  {entry.actor?.name || 'System'}
                                </p>
                                <p className="truncate text-[11.5px] capitalize text-[#6B746E]">
                                  {(entry.actor?.actorType || '').replace(/_/g, ' ')}
                                </p>
                              </div>
                            </div>
                          </td>
                        )}
                        <td className="px-4 py-3.5">
                          <TagPill>{prettifyAction(entry.actionType)}</TagPill>
                        </td>
                        <td className="px-4 py-3.5 font-mono text-[12px] text-[#3F4943]">
                          {entity}
                        </td>
                        <td className="max-w-[320px] truncate px-4 py-3.5 text-[#3F4943]">
                          {detail}
                        </td>
                        {!isMyActivity && (
                          <td className="whitespace-nowrap px-5 py-3.5 text-right font-mono text-[12px] text-[#6B746E]">
                            <span className="inline-flex items-center gap-1.5">
                              {entry.resource?.ipAddress || '—'}
                              {open ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                            </span>
                          </td>
                        )}
                      </tr>
                      {open && (
                        <tr key={`${entry.id}-detail`} className="bg-[#FAFBF9]">
                          <td colSpan={6} className="px-5 py-4">
                            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 text-[12px]">
                              <div className="rounded-lg border border-[#E6EBE5] bg-white p-3">
                                <p className="mb-1.5 font-semibold text-[#6B746E] uppercase tracking-wide text-[10.5px]">Before</p>
                                <pre className="overflow-x-auto text-[#14201A] font-mono">
                                  {JSON.stringify(entry.changes?.before ?? {}, null, 2)}
                                </pre>
                              </div>
                              <div className="rounded-lg border border-[#E6EBE5] bg-white p-3">
                                <p className="mb-1.5 font-semibold text-[#6B746E] uppercase tracking-wide text-[10.5px]">After</p>
                                <pre className="overflow-x-auto text-[#14201A] font-mono">
                                  {JSON.stringify(entry.changes?.after ?? {}, null, 2)}
                                </pre>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </>
                  )
                })
              )}
            </tbody>
          </table>
        </div>

        <AdminPagination
          page={page}
          totalPages={totalPages}
          total={total}
          limit={limit}
          onPageChange={setPage}
        />
      </div>
    </div>
  )
}

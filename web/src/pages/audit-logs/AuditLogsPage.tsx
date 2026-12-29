import { useState, useEffect, useCallback } from 'react'
import { auditApi, getErrorMessage } from '@/api/client'
import { useDebouncedValue } from '@/hooks/useDebouncedValue'
import { InlineSelectPill, TagPill, AdminPagination } from '@/components/admin/AdminUi'
import { Search, Download, ChevronDown, ChevronUp } from 'lucide-react'
import { toast } from 'sonner'
import type { AuditLogEntry } from '@/types'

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
  { value: 'question_distributed', label: 'Distributed' },
  { value: 'user_verified', label: 'User verified' },
  { value: 'user_suspended', label: 'User suspended' },
  { value: 'user_banned', label: 'User banned' },
  { value: 'user_updated', label: 'User edited' },
  { value: 'wallet_adjusted', label: 'Wallet adjusted' },
  { value: 'withdrawal_processed', label: 'Withdrawal paid' },
  { value: 'legal_doc_published', label: 'Policy published' },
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
        .map(([k, v]) => `${k}: ${String(v)}`)
        .join(' · '),
    )
  }
  return {
    entity: entity.length > 18 ? `${entity.slice(0, 8)}…${entity.slice(-4)}` : entity,
    detail: parts.join(' · ') || entry.outcome?.status || '—',
  }
}

export function AuditLogsPage() {
  const [logs, setLogs] = useState<AuditLogEntry[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [expandedId, setExpandedId] = useState<string | null>(null)

  const [search, setSearch] = useState('')
  const [roleFilter, setRoleFilter] = useState('')
  const [actionFilter, setActionFilter] = useState('')

  const limit = 10
  const debouncedSearch = useDebouncedValue(search, 350)

  const loadLogs = useCallback(() => {
    setLoading(true)
    auditApi
      .getAuditLogs({
        page,
        limit,
        sortBy: 'createdAt',
        sortOrder: 'DESC',
        search: debouncedSearch || undefined,
        role: roleFilter || undefined,
        actionType: actionFilter || undefined,
      })
      .then((res) => {
        setLogs(res.data)
        setTotal(res.total)
      })
      .catch((e) => toast.error(getErrorMessage(e, 'Failed to load audit logs')))
      .finally(() => setLoading(false))
  }, [page, debouncedSearch, roleFilter, actionFilter])

  useEffect(() => {
    loadLogs()
  }, [loadLogs])

  const exportCsv = () => {
    const header = ['Time', 'Actor', 'Role', 'Action', 'Entity', 'Details', 'IP Address']
    const rows = logs.map((e) => {
      const { entity, detail } = summarizeContext(e)
      return [
        shortDateTime(e.createdAt),
        e.actor?.name || 'System',
        e.actor?.actorType || '',
        prettifyAction(e.actionType),
        entity,
        detail,
        e.resource?.ipAddress || '',
      ]
        .map((v) => `"${String(v).replace(/"/g, '""')}"`)
        .join(',')
    })
    const blob = new Blob([[header.join(','), ...rows].join('\n')], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `audit_logs_${Date.now()}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const totalPages = Math.max(1, Math.ceil(total / limit))

  return (
    <div className="overflow-hidden rounded-[14px] border border-[#DCE4DD] bg-white">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-2.5 px-5 py-4">
        <div className="relative w-full min-w-[200px] sm:w-[270px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B746E]" />
          <input
            type="search"
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1) }}
            placeholder="Search actor, entity or detail"
            className="h-9 w-full rounded-[10px] border border-[#DCE4DD] bg-white pl-9 pr-3 text-[13px] text-[#14201A] placeholder:text-[#8B958F] focus:border-[#00552F] focus:outline-none focus:ring-1 focus:ring-[#00552F]"
          />
        </div>

        <InlineSelectPill
          prefix="Role"
          value={roleFilter}
          onChange={(v) => { setRoleFilter(v); setPage(1) }}
          options={ROLE_OPTIONS}
          ariaLabel="Filter by actor role"
        />

        <InlineSelectPill
          prefix="Action"
          value={actionFilter}
          onChange={(v) => { setActionFilter(v); setPage(1) }}
          options={ACTION_OPTIONS}
          ariaLabel="Filter by action type"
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
              <th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6B746E]">Actor</th>
              <th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6B746E]">Action</th>
              <th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6B746E]">Entity</th>
              <th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6B746E]">Details</th>
              <th className="px-5 py-3 text-right text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6B746E]">IP address</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#EEF1EC]">
            {loading ? (
              Array.from({ length: 8 }).map((_, i) => (
                <tr key={i}>
                  {Array.from({ length: 6 }).map((__, j) => (
                    <td key={j} className="px-4 py-3.5">
                      <div className="h-4 w-20 animate-pulse rounded bg-[#EDF1EB]" />
                    </td>
                  ))}
                </tr>
              ))
            ) : logs.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-5 py-12 text-center text-[#6B746E]">
                  No audit log entries match your filters.
                </td>
              </tr>
            ) : (
              logs.map((entry) => {
                const { entity, detail } = summarizeContext(entry)
                const open = expandedId === entry.id
                return (
                  <>
                    <tr
                      key={entry.id}
                      onClick={() => setExpandedId(open ? null : entry.id)}
                      className="cursor-pointer transition-colors hover:bg-[#FAFBF9]"
                    >
                      <td className="whitespace-nowrap px-5 py-3.5 text-[12.5px] text-[#3F4943] tabular-nums">
                        {shortDateTime(entry.createdAt)}
                      </td>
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
                      <td className="px-4 py-3.5">
                        <TagPill>{prettifyAction(entry.actionType)}</TagPill>
                      </td>
                      <td className="px-4 py-3.5 font-mono text-[12px] text-[#3F4943]">
                        {entity}
                      </td>
                      <td className="max-w-[260px] truncate px-4 py-3.5 text-[#3F4943]">
                        {detail}
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5 text-right font-mono text-[12px] text-[#6B746E]">
                        <span className="inline-flex items-center gap-1.5">
                          {entry.resource?.ipAddress || '—'}
                          {open ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                        </span>
                      </td>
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
  )
}

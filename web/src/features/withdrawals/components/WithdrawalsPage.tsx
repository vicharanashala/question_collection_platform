import { useState, useEffect, useCallback } from 'react'
import { useSearchParams } from 'react-router-dom'
import { adminApi, lgdApi, getErrorMessage, type LgdState } from '@/services/api'
import { useDebouncedValue } from '@/hooks/ui/useDebouncedValue'
import {
  StatusPill,
  InlineSelectPill,
  AdminPagination,
  formatLocationShort,
} from '@/components/admin/AdminUi'
import { ExportMenu } from '@/shared/components/ExportMenu'
import { WithdrawalDetailModal } from '@/features/withdrawals/components/WithdrawalDetailModal'
import { ReasonDialog } from '@/shared/components/ReasonDialog'
import { Switch } from '@/components/atoms/switch'
import { cn, formatINR, formatNumber } from '@/lib/utils'
import { Search, ArrowUp } from 'lucide-react'
import { toast } from 'sonner'
import { exportDate, type ExportColumn } from '@/lib/exportData'
import type { Withdrawal, WithdrawalsSummary } from '@/types'

type StatusTab = '' | 'pending' | 'processing' | 'completed' | 'failed'

const WITHDRAWAL_EXPORT_COLUMNS: ExportColumn<Withdrawal>[] = [
  { header: 'Requested', value: (w) => exportDate(w.createdAt, true) },
  { header: 'Processed', value: (w) => exportDate(w.processedAt, true) },
  { header: 'Name', value: (w) => w.user?.name },
  { header: 'Mobile', value: (w) => w.user?.mobileNumber },
  { header: 'State', value: (w) => w.user?.state },
  { header: 'Method', value: (w) => w.payoutMethod },
  { header: 'Amount (INR)', value: (w) => Number(w.amount) },
  { header: 'Status', value: (w) => w.status },
  { header: 'UTR', value: (w) => w.utrNumber },
]

function initials(name?: string | null, mobile?: string | null): string {
  const src = (name || mobile || 'U').trim()
  const parts = src.split(/\s+/)
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase()
}

function formatMethod(w: Withdrawal): string {
  const details = (w.payoutDetails ?? {}) as Record<string, unknown>
  if (w.payoutMethod === 'upi') {
    const vpa = String(details.vpa || details.upiId || details.upi || '')
    return vpa ? `UPI · ${vpa}` : 'UPI'
  }
  const acct = String(details.accountNumber || details.last4 || '')
  const bank = String(details.bankName || 'Bank')
  return acct ? `${bank} · ••${acct.slice(-4)}` : 'Bank transfer'
}

function withdrawalStatusPill(status: string) {
  if (status === 'completed') return <StatusPill variant="approved" label="Paid" />
  if (status === 'processing') return <StatusPill variant="held" label="Processing" />
  if (status === 'pending') return <StatusPill variant="pending" label="Pending" />
  if (status === 'failed' || status === 'rejected') return <StatusPill variant="rejected" label={status === 'rejected' ? 'Rejected' : 'Failed'} />
  return <StatusPill variant="neutral" label={status} />
}

function shortDateTime(iso?: string | null): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) + ', ' +
    d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false })
}

export function WithdrawalsPage() {
  const [searchParams] = useSearchParams()
  const initialStatus = (searchParams.get('status') ?? '') as StatusTab
  const validInitialStatus: StatusTab = ['pending', 'processing', 'completed', 'failed'].includes(initialStatus)
    ? initialStatus
    : ''

  const [items, setItems] = useState<Withdrawal[]>([])
  const [total, setTotal] = useState(0)
  const [summary, setSummary] = useState<WithdrawalsSummary | null>(null)
  const [states, setStates] = useState<LgdState[]>([])
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)

  const [statusTab, setStatusTab] = useState<StatusTab>(validInitialStatus)
  const [search, setSearch] = useState('')
  const [stateFilter, setStateFilter] = useState('')
  const [excludeTesters, setExcludeTesters] = useState(true)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [bulkBusy, setBulkBusy] = useState(false)

  const [detailTarget, setDetailTarget] = useState<Withdrawal | null>(null)
  const [reasonDialog, setReasonDialog] = useState<{
    open: boolean
    withdrawalIds: string[]
    mode: 'reject'
    amount: number
    userName: string
  } | null>(null)

  const limit = 8
  const debouncedSearch = useDebouncedValue(search, 350)

  const loadSummary = useCallback(() => {
    adminApi.getWithdrawalsSummary().then(setSummary).catch(() => { /* ignore */ })
  }, [])

  const loadItems = useCallback(() => {
    setLoading(true)
    adminApi
      .listWithdrawals({
        page,
        limit,
        status: statusTab || undefined,
        search: debouncedSearch || undefined,
        state: stateFilter || undefined,
        tester: excludeTesters ? 'exclude' : undefined,
      })
      .then((res) => {
        setItems(res.items)
        setTotal(res.total)
        setSelectedIds(new Set())
      })
      .catch((e) => toast.error(getErrorMessage(e, 'Failed to load withdrawals')))
      .finally(() => setLoading(false))
  }, [page, statusTab, debouncedSearch, stateFilter, excludeTesters])

  useEffect(() => {
    lgdApi.getStates().then((r) => setStates(r.states)).catch(() => { /* ignore */ })
  }, [])

  useEffect(() => {
    loadSummary()
  }, [loadSummary])

  useEffect(() => {
    loadItems()
  }, [loadItems])

  const selectedItems = items.filter((w) => selectedIds.has(w.id))
  const selectedAmount = selectedItems.reduce((sum, w) => sum + Number(w.amount), 0)

  const toggleRow = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const handleBulkApprove = async () => {
    if (selectedItems.length === 0) return
    setBulkBusy(true)
    let ok = 0
    try {
      for (const w of selectedItems) {
        if (w.status !== 'pending') continue
        await adminApi.processWithdrawal(w.id, { action: 'approve' })
        ok += 1
      }
      toast.success(`Approved ${ok} withdrawal${ok === 1 ? '' : 's'}`)
      loadItems()
      loadSummary()
    } catch (e) {
      toast.error(getErrorMessage(e, 'Failed to approve withdrawals'))
    } finally {
      setBulkBusy(false)
    }
  }

  const handleBulkReject = async (reason?: string) => {
    if (!reasonDialog) return
    setBulkBusy(true)
    const rejectionReason = reason?.trim() || 'Rejected by admin'
    try {
      for (const id of reasonDialog.withdrawalIds) {
        await adminApi.processWithdrawal(id, { action: 'reject', rejectionReason })
      }
      toast.success(`Rejected ${reasonDialog.withdrawalIds.length} withdrawal${reasonDialog.withdrawalIds.length === 1 ? '' : 's'}`)
      setReasonDialog(null)
      loadItems()
      loadSummary()
    } catch (e) {
      toast.error(getErrorMessage(e, 'Failed to reject withdrawals'))
    } finally {
      setBulkBusy(false)
    }
  }

  const tabs: { key: StatusTab; label: string; count?: number }[] = [
    { key: '', label: 'All' },
    { key: 'pending', label: 'Pending', count: summary?.pendingCount },
    { key: 'processing', label: 'Processing', count: summary?.processingCount },
    { key: 'completed', label: 'Paid' },
    { key: 'failed', label: 'Failed' },
  ]

  const totalPages = Math.max(1, Math.ceil(total / limit))

  return (
    <div className="space-y-5">
      {/* 4 KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-[14px] border border-[#DCE4DD] bg-white px-5 py-4">
          <p className="text-[13px] text-[#55605A]">Pending</p>
          <p className="font-heading mt-1.5 text-[28px] font-bold text-[#14201A] tabular-nums">
            {summary ? formatNumber(summary.pendingCount) : '—'}
          </p>
          <p className="mt-1.5 text-[12px] text-[#6B746E]">
            ₹{formatINR(summary?.pendingAmount ?? 0)} to pay
          </p>
        </div>
        <div className="rounded-[14px] border border-[#DCE4DD] bg-white px-5 py-4">
          <p className="text-[13px] text-[#55605A]">Processing</p>
          <p className="font-heading mt-1.5 text-[28px] font-bold text-[#14201A] tabular-nums">
            {summary ? formatNumber(summary.processingCount) : '—'}
          </p>
          <p className="mt-1.5 text-[12px] text-[#6B746E]">
            ₹{formatINR(summary?.processingAmount ?? 0)} with bank
          </p>
        </div>
        <div className="rounded-[14px] border border-[#DCE4DD] bg-white px-5 py-4">
          <p className="text-[13px] text-[#55605A]">Paid (30d)</p>
          <p className="font-heading mt-1.5 text-[28px] font-bold text-[#14201A] tabular-nums">
            {summary ? `₹${formatINR(summary.paid30dAmount)}` : '—'}
          </p>
          {summary && summary.paid30dGrowth !== 0 && (
            <p className={cn('mt-1.5 inline-flex items-center gap-0.5 text-[12px] font-semibold', summary.paid30dGrowth > 0 ? 'text-[#00552F]' : 'text-[#A3221B]')}>
              <ArrowUp className={cn('h-3 w-3', summary.paid30dGrowth < 0 && 'rotate-180')} />
              {Math.abs(summary.paid30dGrowth)}%
            </p>
          )}
        </div>
        <div className="rounded-[14px] border border-[#DCE4DD] bg-white px-5 py-4">
          <p className="text-[13px] text-[#55605A]">Failed (30d)</p>
          <p className="font-heading mt-1.5 text-[28px] font-bold text-[#14201A] tabular-nums">
            {summary ? formatNumber(summary.failed30dCount) : '—'}
          </p>
          <p className="mt-1.5 text-[12px] text-[#6B746E]">auto-refunded to wallet</p>
        </div>
      </div>

      {/* Status Tabs */}
      <div className="inline-flex flex-wrap items-center rounded-[11px] bg-[#ECEBE3] p-1 gap-0.5">
        {tabs.map((tab) => (
          <button
            key={tab.key || 'all'}
            type="button"
            onClick={() => { setStatusTab(tab.key); setPage(1) }}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-[8px] px-3.5 py-1.5 text-[13px] transition-all',
              statusTab === tab.key
                ? 'bg-white font-semibold text-[#14201A] shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                : 'font-medium text-[#55605A] hover:text-[#14201A]',
            )}
          >
            <span>{tab.label}</span>
            {tab.count !== undefined && (
              <span className="text-[12px] tabular-nums text-[#6B746E]">{formatNumber(tab.count)}</span>
            )}
          </button>
        ))}
      </div>

      {/* Main Card */}
      <div className="overflow-hidden rounded-[14px] border border-[#DCE4DD] bg-white">
        {/* Toolbar */}
        <div className="flex flex-wrap items-center gap-2.5 px-5 py-4">
          <div className="relative w-full min-w-[200px] sm:w-[240px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B746E]" />
            <input
              type="search"
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1) }}
              placeholder="Name or mobile number…"
              className="h-9 w-full rounded-[10px] border border-[#DCE4DD] bg-white pl-9 pr-3 text-[13px] text-[#14201A] placeholder:text-[#8B958F] focus:border-[#00552F] focus:outline-none focus:ring-1 focus:ring-[#00552F]"
            />
          </div>

          <InlineSelectPill
            prefix="State"
            value={stateFilter}
            onChange={(v) => { setStateFilter(v); setPage(1) }}
            options={[
              { value: '', label: 'All states' },
              ...states.map((s) => ({ value: s.name, label: s.name })),
            ]}
            ariaLabel="Filter by state"
          />

          <div className="flex items-center gap-2 px-2">
            <Switch checked={excludeTesters} onCheckedChange={(c) => { setExcludeTesters(c); setPage(1) }} />
            <span className="text-[13px] text-[#3F4943]">Exclude testers</span>
          </div>

          <div className="ml-auto">
            <ExportMenu
              name="withdrawals"
              columns={WITHDRAWAL_EXPORT_COLUMNS}
              disabled={total === 0}
              fetchPage={(p, l) =>
                adminApi.listWithdrawals({
                  page: p,
                  limit: l,
                  status: statusTab || undefined,
                  search: debouncedSearch || undefined,
                  state: stateFilter || undefined,
                  tester: excludeTesters ? 'exclude' : undefined,
                })
              }
            />
          </div>
        </div>

        {/* Contextual bulk selection bar */}
        {selectedItems.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E6EBE5] bg-[#F2F7F3] px-5 py-2.5">
            <p className="text-[13px] font-semibold text-[#14201A] tabular-nums">
              {selectedItems.length} selected · ₹{selectedAmount.toFixed(2)}
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={bulkBusy}
                onClick={() =>
                  setReasonDialog({
                    open: true,
                    withdrawalIds: selectedItems.map((w) => w.id),
                    mode: 'reject',
                    amount: selectedAmount,
                    userName: `${selectedItems.length} request${selectedItems.length === 1 ? '' : 's'}`,
                  })
                }
                className="h-8 rounded-lg border border-[#F2C7C4] bg-white px-3 text-[12.5px] font-semibold text-[#A3221B] hover:bg-[#FCEAE8]"
              >
                Reject
              </button>
              <button
                type="button"
                disabled={bulkBusy}
                onClick={handleBulkApprove}
                className="h-8 rounded-lg bg-[#00552F] px-3.5 text-[12.5px] font-semibold text-white hover:bg-[#004425] disabled:opacity-50"
              >
                Approve &amp; pay {selectedItems.length}
              </button>
            </div>
          </div>
        )}

        {/* Table */}
        <div className="overflow-x-auto border-t border-[#EEF1EC]">
          <table className="w-full border-collapse text-[13.5px]">
            <thead>
              <tr className="border-b border-[#E6EBE5]">
                <th className="w-10 px-4 py-3" />
                <th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6B746E]">User</th>
                <th className="px-4 py-3 text-right text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6B746E]">Amount</th>
                <th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6B746E]">Method</th>
                <th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6B746E]">State</th>
                <th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6B746E]">Status</th>
                <th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6B746E]">Requested</th>
                <th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6B746E]">Processed</th>
                <th className="px-5 py-3 text-right text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6B746E]">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF1EC]">
              {loading ? (
                Array.from({ length: limit }).map((_, i) => (
                  <tr key={i}>
                    {Array.from({ length: 9 }).map((__, j) => (
                      <td key={j} className="px-4 py-3.5">
                        <div className="h-4 w-16 animate-pulse rounded bg-[#EDF1EB]" />
                      </td>
                    ))}
                  </tr>
                ))
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-5 py-12 text-center text-[#6B746E]">
                    No withdrawal requests match your filters.
                  </td>
                </tr>
              ) : (
                items.map((w) => {
                  const canSelect = w.status === 'pending'
                  const checked = selectedIds.has(w.id)
                  return (
                    <tr
                      key={w.id}
                      className={cn(
                        'transition-colors hover:bg-[#FAFBF9]',
                        checked && 'bg-[#F2F7F3]',
                      )}
                    >
                      <td className="px-4 py-3.5 text-center">
                        <input
                          type="checkbox"
                          disabled={!canSelect}
                          checked={checked}
                          onChange={() => toggleRow(w.id)}
                          className="h-4 w-4 rounded border-[#C4D6CA] accent-[#00552F] disabled:opacity-30"
                        />
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-3">
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#F1F5EE] text-[12px] font-bold text-[#14201A]">
                            {initials(w.user?.name, w.user?.mobileNumber)}
                          </div>
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-[#14201A]">{w.user?.name || '—'}</p>
                            <p className="truncate text-[12px] text-[#6B746E]">{w.user?.mobileNumber || '—'}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-right font-bold text-[#14201A] tabular-nums">
                        ₹{Number(w.amount).toFixed(2)}
                      </td>
                      <td className="max-w-[200px] truncate px-4 py-3.5 text-[#3F4943]">
                        {formatMethod(w)}
                      </td>
                      <td className="px-4 py-3.5 text-[#3F4943]">
                        {formatLocationShort(null, w.user?.state)}
                      </td>
                      <td className="px-4 py-3.5">{withdrawalStatusPill(w.status)}</td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-[12.5px] text-[#3F4943]">
                        {shortDateTime(w.createdAt)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-[12.5px] text-[#6B746E]">
                        {w.status === 'processing'
                          ? 'In progress'
                          : w.processedAt
                            ? shortDateTime(w.processedAt)
                            : '—'}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <button
                          type="button"
                          onClick={() => setDetailTarget(w)}
                          className="h-8 rounded-lg border border-[#DCE4DD] bg-white px-3 text-[12.5px] font-semibold text-[#14201A] hover:bg-[#F1F5EE]"
                        >
                          Details
                        </button>
                      </td>
                    </tr>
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

      {detailTarget && (
        <WithdrawalDetailModal
          open
          withdrawal={detailTarget}
          onClose={() => setDetailTarget(null)}
          onActioned={() => {
            setDetailTarget(null)
            loadItems()
            loadSummary()
          }}
        />
      )}

      {reasonDialog && (
        <ReasonDialog
          open={reasonDialog.open}
          onOpenChange={(open) => {
            if (!open) setReasonDialog(null)
          }}
          mode={reasonDialog.mode}
          amount={reasonDialog.amount}
          userName={reasonDialog.userName}
          onConfirm={handleBulkReject}
        />
      )}
    </div>
  )
}

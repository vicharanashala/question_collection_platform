import { useState, useEffect, useCallback } from 'react'
import { useSearchParams } from 'react-router-dom'
import { adminApi, getErrorMessage } from '@/services/api'
import { useAuth } from '@/stores/AuthContext'
import { useDebouncedValue } from '@/hooks/ui/useDebouncedValue'
import { AdminPagination, formatShortDate } from '@/components/admin/AdminUi'
import { ExportMenu } from '@/shared/components/ExportMenu'
import { WalletDetailModal } from '@/features/wallets/components/WalletDetailModal'
import { cn, formatINR, formatNumber } from '@/lib/utils'
import { Search } from 'lucide-react'
import { toast } from 'sonner'
import type { ExportColumn } from '@/lib/exportData'
import type { WalletSummary, WalletTotals } from '@/types'

const WALLET_EXPORT_COLUMNS: ExportColumn<WalletSummary>[] = [
  { header: 'Name', value: (w) => w.user.name },
  { header: 'Mobile', value: (w) => w.user.mobileNumber },
  { header: 'State', value: (w) => w.user.state },
  { header: 'Balance (INR)', value: (w) => Number(w.balance) },
  { header: 'Total Earned (INR)', value: (w) => Number(w.totalEarned) },
  { header: 'Total Withdrawn (INR)', value: (w) => Number(w.totalWithdrawn) },
]

function initials(name?: string | null, mobile?: string | null): string {
  const src = (name || mobile || 'U').trim()
  const parts = src.split(/\s+/)
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase()
}

export function WalletsPage() {
  const [searchParams] = useSearchParams()
  const { user: currentUser } = useAuth()
  const isSuperAdmin = currentUser?.role === 'super_admin'

  const [wallets, setWallets] = useState<WalletSummary[]>([])
  const [total, setTotal] = useState(0)
  const [totals, setTotals] = useState<WalletTotals | null>(null)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')

  // Right-side adjust balance panel
  const [selectedWallet, setSelectedWallet] = useState<WalletSummary | null>(null)
  const [adjustType, setAdjustType] = useState<'credit' | 'debit'>('credit')
  const [amount, setAmount] = useState('')
  const [reason, setReason] = useState('')
  const [adjusting, setAdjusting] = useState(false)

  // Detail modal
  const [detailWallet, setDetailWallet] = useState<WalletSummary | null>(null)

  const limit = 7
  const debouncedSearch = useDebouncedValue(search, 350)
  const targetUserId = searchParams.get('userId') ?? ''

  const loadTotals = useCallback(() => {
    adminApi
      .getWalletsSummary({ search: debouncedSearch || undefined })
      .then(setTotals)
      .catch(() => { /* ignore */ })
  }, [debouncedSearch])

  const loadWallets = useCallback(() => {
    setLoading(true)
    adminApi
      .getWallets({
        page,
        limit,
        search: debouncedSearch || undefined,
      })
      .then((res) => {
        setWallets(res.items)
        setTotal(res.total)
        setSelectedWallet((prev) => {
          if (targetUserId) {
            const match = res.items.find((w) => w.userId === targetUserId)
            if (match) return match
          }
          if (prev) {
            const refreshed = res.items.find((w) => w.userId === prev.userId)
            if (refreshed) return refreshed
          }
          return res.items[0] ?? null
        })
      })
      .catch((e) => toast.error(getErrorMessage(e, 'Failed to load wallets')))
      .finally(() => setLoading(false))
  }, [page, debouncedSearch, targetUserId])

  useEffect(() => {
    loadTotals()
  }, [loadTotals])

  useEffect(() => {
    loadWallets()
  }, [loadWallets])

  const handleAdjust = async () => {
    if (!selectedWallet || !isSuperAdmin) return
    const num = Number(amount)
    if (!Number.isFinite(num) || num <= 0) {
      toast.error('Enter a valid positive amount')
      return
    }
    if (!reason.trim()) {
      toast.error('Please enter a reason for the audit log')
      return
    }
    const signed = adjustType === 'debit' ? -num : num
    setAdjusting(true)
    try {
      await adminApi.adjustWallet(selectedWallet.userId, {
        amount: signed,
        reason: reason.trim(),
      })
      toast.success(
        adjustType === 'credit'
          ? `Credited ₹${num} to ${selectedWallet.user.name}`
          : `Debited ₹${num} from ${selectedWallet.user.name}`,
      )
      setAmount('')
      setReason('')
      loadWallets()
      loadTotals()
    } catch (e) {
      toast.error(getErrorMessage(e, 'Adjustment failed'))
    } finally {
      setAdjusting(false)
    }
  }

  const totalPages = Math.max(1, Math.ceil(total / limit))
  const parsedAmount = Number(amount)
  const displayAmount = Number.isFinite(parsedAmount) && parsedAmount > 0 ? parsedAmount : 0

  return (
    <div className="space-y-5">
      {/* 4 KPI cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-[14px] border border-[#DCE4DD] bg-white px-5 py-4">
          <p className="text-[13px] text-[#55605A]">Total balance held</p>
          <p className="font-heading mt-1.5 text-[28px] font-bold text-[#14201A] tabular-nums">
            {totals ? `₹${formatINR(totals.totalBalance)}` : '—'}
          </p>
          <p className="mt-1.5 text-[12px] text-[#6B746E]">
            {totals ? `${formatNumber(totals.totalWallets)} wallets` : 'Loading…'}
          </p>
        </div>
        <div className="rounded-[14px] border border-[#DCE4DD] bg-white px-5 py-4">
          <p className="text-[13px] text-[#55605A]">Rewards credited (30d)</p>
          <p className="font-heading mt-1.5 text-[28px] font-bold text-[#14201A] tabular-nums">
            {totals ? `₹${formatINR(totals.rewardsCredited30d ?? 0)}` : '—'}
          </p>
          <p className="mt-1.5 text-[12px] font-semibold text-[#00552F]">
            All-time ₹{formatINR(totals?.totalDistributed ?? 0)}
          </p>
        </div>
        <div className="rounded-[14px] border border-[#DCE4DD] bg-white px-5 py-4">
          <p className="text-[13px] text-[#55605A]">Withdrawn (30d)</p>
          <p className="font-heading mt-1.5 text-[28px] font-bold text-[#14201A] tabular-nums">
            {totals ? `₹${formatINR(totals.withdrawn30d ?? 0)}` : '—'}
          </p>
          <p className="mt-1.5 text-[12px] text-[#6B746E]">
            All-time ₹{formatINR(totals?.totalWithdrawn ?? 0)}
          </p>
        </div>
        <div className="rounded-[14px] border border-[#DCE4DD] bg-white px-5 py-4">
          <p className="text-[13px] text-[#55605A]">Manual adjustments (30d)</p>
          <p className="font-heading mt-1.5 text-[28px] font-bold text-[#14201A] tabular-nums">
            {totals ? `₹${formatINR(Math.abs(totals.manualAdjustments30dAmount ?? 0))}` : '—'}
          </p>
          <p className="mt-1.5 text-[12px] text-[#6B746E]">
            {totals?.manualAdjustments30dCount ?? 0} adjustment{(totals?.manualAdjustments30dCount ?? 0) === 1 ? '' : 's'}
          </p>
        </div>
      </div>

      {/* Main 2-column Split */}
      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_336px]">
        {/* Left: Wallets table */}
        <div className="overflow-hidden rounded-[14px] border border-[#DCE4DD] bg-white">
          <div className="flex flex-wrap items-center justify-between gap-2.5 px-5 py-4">
            <div className="relative w-full min-w-[200px] sm:w-[260px]">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B746E]" />
              <input
                type="search"
                value={search}
                onChange={(e) => { setSearch(e.target.value); setPage(1) }}
                placeholder="Search by name or mobile..."
                className="h-9 w-full rounded-[10px] border border-[#DCE4DD] bg-white pl-9 pr-3 text-[13px] text-[#14201A] placeholder:text-[#8B958F] focus:border-[#00552F] focus:outline-none focus:ring-1 focus:ring-[#00552F]"
              />
            </div>
            <ExportMenu
              name="wallets"
              columns={WALLET_EXPORT_COLUMNS}
              disabled={total === 0}
              fetchPage={(p, l) => adminApi.getWallets({ page: p, limit: l, search: debouncedSearch || undefined })}
            />
          </div>

          <div className="overflow-x-auto border-t border-[#EEF1EC]">
            <table className="w-full border-collapse text-[13.5px]">
              <thead>
                <tr className="border-b border-[#E6EBE5]">
                  <th className="px-5 py-3 text-left text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6B746E]">
                    User
                  </th>
                  <th className="px-4 py-3 text-right text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6B746E]">
                    Balance
                  </th>
                  <th className="px-4 py-3 text-right text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6B746E]">
                    Earned
                  </th>
                  <th className="px-4 py-3 text-right text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6B746E]">
                    Withdrawn
                  </th>
                  <th className="px-5 py-3 text-right text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6B746E]">
                    Joined
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF1EC]">
                {loading ? (
                  Array.from({ length: limit }).map((_, i) => (
                    <tr key={i}>
                      {Array.from({ length: 5 }).map((__, j) => (
                        <td key={j} className="px-4 py-4">
                          <div className="h-4 w-20 animate-pulse rounded bg-[#EDF1EB]" />
                        </td>
                      ))}
                    </tr>
                  ))
                ) : wallets.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-5 py-12 text-center text-[#6B746E]">
                      No wallets found.
                    </td>
                  </tr>
                ) : (
                  wallets.map((w) => {
                    const active = selectedWallet?.userId === w.userId
                    return (
                      <tr
                        key={w.id}
                        onClick={() => setSelectedWallet(w)}
                        onDoubleClick={() => setDetailWallet(w)}
                        className={cn(
                          'cursor-pointer transition-colors hover:bg-[#FAFBF9]',
                          active && 'bg-[#F2F7F3]',
                        )}
                      >
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-3">
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#F1F5EE] text-[12px] font-bold text-[#14201A]">
                              {initials(w.user.name, w.user.mobileNumber)}
                            </div>
                            <div className="min-w-0">
                              <p className="truncate font-semibold text-[#14201A]">
                                {w.user.name || '—'}
                              </p>
                              <p className="truncate text-[12px] text-[#6B746E]">
                                {w.user.mobileNumber}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3.5 text-right font-bold text-[#14201A] tabular-nums">
                          ₹{Number(w.balance).toFixed(2)}
                        </td>
                        <td className="px-4 py-3.5 text-right text-[#3F4943] tabular-nums">
                          ₹{formatNumber(Number(w.totalEarned))}
                        </td>
                        <td className="px-4 py-3.5 text-right text-[#3F4943] tabular-nums">
                          ₹{formatNumber(Number(w.totalWithdrawn))}
                        </td>
                        <td className="whitespace-nowrap px-5 py-3.5 text-right text-[12.5px] text-[#55605A]">
                          {formatShortDate(w.user.createdAt)}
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

        {/* Right: Adjust Balance Panel */}
        <div className="rounded-[16px] border border-[#DCE4DD] bg-white p-5 xl:sticky xl:top-0">
          <h3 className="font-heading text-[16px] font-bold text-[#14201A] mb-4">
            Adjust balance
          </h3>

          {!selectedWallet ? (
            <p className="py-10 text-center text-[13px] text-[#6B746E]">
              Select a wallet row to view balance and make an adjustment.
            </p>
          ) : (
            <>
              <div className="flex items-center gap-3 mb-4">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#F1F5EE] text-[12px] font-bold text-[#14201A]">
                  {initials(selectedWallet.user.name, selectedWallet.user.mobileNumber)}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[14px] font-semibold text-[#14201A]">
                    {selectedWallet.user.name}
                  </p>
                  <p className="truncate text-[12px] text-[#6B746E]">
                    {selectedWallet.user.mobileNumber}
                  </p>
                </div>
              </div>

              <div className="mb-4 flex items-center justify-between rounded-[11px] bg-[#F1F5EE] px-4 py-3">
                <span className="text-[12.5px] text-[#55605A]">Current balance</span>
                <span className="font-heading text-[16px] font-bold text-[#14201A] tabular-nums">
                  ₹{Number(selectedWallet.balance).toFixed(2)}
                </span>
              </div>

              <p className="mb-1.5 text-[12px] font-semibold text-[#14201A]">Type</p>
              <div className="grid grid-cols-2 gap-2 mb-4">
                <button
                  type="button"
                  onClick={() => setAdjustType('credit')}
                  className={cn(
                    'h-9 rounded-[9px] border text-[13px] font-semibold transition-colors',
                    adjustType === 'credit'
                      ? 'border-[#00552F] bg-[#E6F4EC] text-[#00552F]'
                      : 'border-[#DCE4DD] bg-white text-[#3F4943] hover:bg-[#F8F7F2]',
                  )}
                >
                  Credit
                </button>
                <button
                  type="button"
                  onClick={() => setAdjustType('debit')}
                  className={cn(
                    'h-9 rounded-[9px] border text-[13px] font-semibold transition-colors',
                    adjustType === 'debit'
                      ? 'border-[#A3221B] bg-[#FCEAE8] text-[#A3221B]'
                      : 'border-[#DCE4DD] bg-white text-[#3F4943] hover:bg-[#F8F7F2]',
                  )}
                >
                  Debit
                </button>
              </div>

              <label className="mb-1.5 block text-[12px] font-semibold text-[#14201A]">
                Amount (₹)
              </label>
              <input
                type="number"
                min="1"
                step="1"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="20"
                disabled={!isSuperAdmin}
                className="mb-4 h-9 w-full rounded-[9px] border border-[#DCE4DD] bg-white px-3 text-[13.5px] text-[#14201A] placeholder:text-[#8B958F] focus:border-[#00552F] focus:outline-none focus:ring-1 focus:ring-[#00552F] disabled:opacity-60"
              />

              <label className="mb-1.5 block text-[12px] font-semibold text-[#14201A]">
                Reason <span className="font-normal text-[#6B746E]">(shown in audit log)</span>
              </label>
              <textarea
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Bonus for Anveshan field visit…"
                disabled={!isSuperAdmin}
                className="mb-3 w-full resize-none rounded-[9px] border border-[#DCE4DD] bg-white px-3 py-2 text-[13px] text-[#14201A] placeholder:text-[#8B958F] focus:border-[#00552F] focus:outline-none focus:ring-1 focus:ring-[#00552F] disabled:opacity-60"
              />

              <p className="mb-4 text-[11.5px] text-[#6B746E]">
                Adjustments over ₹500 need a second super admin to approve.
              </p>

              <button
                type="button"
                onClick={handleAdjust}
                disabled={!isSuperAdmin || adjusting || displayAmount <= 0}
                className={cn(
                  'h-10 w-full rounded-[10px] text-[13.5px] font-semibold text-white transition-colors disabled:opacity-50',
                  adjustType === 'credit'
                    ? 'bg-[#00552F] hover:bg-[#004425]'
                    : 'bg-[#A3221B] hover:bg-[#8A1C16]',
                )}
              >
                {adjusting
                  ? 'Processing…'
                  : adjustType === 'credit'
                    ? `Credit ₹${displayAmount} to wallet`
                    : `Debit ₹${displayAmount} from wallet`}
              </button>

              <button
                type="button"
                onClick={() => setDetailWallet(selectedWallet)}
                className="mt-2.5 h-9 w-full rounded-[10px] border border-[#DCE4DD] bg-white text-[13px] font-semibold text-[#14201A] hover:bg-[#F1F5EE]"
              >
                View transaction history
              </button>
            </>
          )}
        </div>
      </div>

      {detailWallet && (
        <WalletDetailModal
          open={!!detailWallet}
          userId={detailWallet.userId}
          onClose={() => {
            setDetailWallet(null)
            loadWallets()
            loadTotals()
          }}
        />
      )}
    </div>
  )
}

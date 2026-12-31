import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts'
import {
  Download,
  CreditCard,
  Wallet,
  Users,
  ChevronRight,
} from 'lucide-react'
import { adminApi, getErrorMessage } from '@/api/client'
import { StatusPill, relativeTimeShort } from '@/components/admin/AdminUi'
import { cn, formatINR, formatNumber } from '@/lib/utils'
import { toast } from 'sonner'
import type { FinancialSummaryResponse } from '@/types'

const TIME_RANGES: Array<{ key: '30d' | '90d' | 'all'; label: string; days: number }> = [
  { key: '30d', label: '30D', days: 30 },
  { key: '90d', label: '90D', days: 90 },
  { key: 'all', label: 'All time', days: 3650 },
]

function initials(name?: string | null, mobile?: string | null): string {
  const src = (name || mobile || 'U').trim()
  const parts = src.split(/\s+/)
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase()
}

function formatMethod(method: string, details: Record<string, unknown> | null): string {
  const d = details ?? {}
  if (method === 'upi') {
    const vpa = String(d.vpa || d.upiId || d.upi || '')
    return vpa ? `UPI · ${vpa}` : 'UPI'
  }
  const acct = String(d.accountNumber || d.last4 || '')
  const bank = String(d.bankName || 'Bank')
  return acct ? `Bank · ${bank} ••${acct.slice(-4)}` : 'Bank transfer'
}

function shortDateTime(iso?: string | null): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) + ', ' +
    d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false })
}

export function FinanceDashboardPage() {
  const [range, setRange] = useState<'30d' | '90d' | 'all'>('30d')
  const [summary, setSummary] = useState<FinancialSummaryResponse | null>(null)
  const [totalUsers, setTotalUsers] = useState<number | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    const days = TIME_RANGES.find((r) => r.key === range)?.days ?? 30
    setLoading(true)
    Promise.all([
      adminApi.getFinancialSummary({ days }),
      adminApi.getUserStats().catch(() => null),
    ])
      .then(([fin, us]) => {
        if (!active) return
        setSummary(fin)
        if (us) setTotalUsers(us.total)
      })
      .catch((e) => {
        if (active) toast.error(getErrorMessage(e, 'Failed to load financial overview'))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [range])

  const trendData = useMemo(
    () =>
      (summary?.dailyPayoutTrend ?? []).map((row) => {
        const d = new Date(row.date)
        const label = Number.isNaN(d.getTime())
          ? row.date
          : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
        return { date: label, amount: Number(row.amount ?? 0), count: Number(row.count ?? 0) }
      }),
    [summary?.dailyPayoutTrend],
  )

  const handleExport = () => {
    if (!summary) return
    const rows = [
      ['Date', 'Payout count', 'Amount (INR)'],
      ...trendData.map((r) => [r.date, String(r.count), String(r.amount)]),
    ]
    const csv = rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `financial_payout_trend_${range}.csv`
    a.click()
    URL.revokeObjectURL(url)
    toast.success('Export downloaded')
  }

  const pendingCount = summary?.pendingWithdrawals?.count ?? 0
  const pendingAmount = summary?.pendingWithdrawals?.amount ?? 0
  const processingCount = summary?.processingWithdrawals?.count ?? 0
  const processingAmount = summary?.processingWithdrawals?.amount ?? 0
  const completedCount = summary?.completedWithdrawals?.count ?? 0
  const completedAmount = summary?.completedWithdrawals?.amount ?? 0
  const failedCount = summary?.failedWithdrawals?.count ?? 0
  const failedAmount = summary?.failedWithdrawals?.amount ?? 0
  const oldestPendingText = summary?.oldestPendingAt ? `Oldest request waiting ${relativeTimeShort(summary.oldestPendingAt).replace(' ago', '')}` : 'No pending requests'
  const rangeLabel = range === '30d' ? 'last 30 days' : range === '90d' ? 'last 90 days' : 'all time'

  if (loading && !summary) {
    return (
      <div className="space-y-4">
        <div className="h-[112px] animate-pulse rounded-[16px] bg-[#083A25]/15" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-[108px] animate-pulse rounded-[14px] border border-[#DCE4DD] bg-white" />
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-5">
      {/* Top toolbar: range tabs + export */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center rounded-[11px] bg-[#ECEBE3] p-1 gap-0.5">
          {TIME_RANGES.map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setRange(item.key)}
              className={cn(
                'rounded-[8px] px-3.5 py-1.5 text-[13px] transition-all',
                range === item.key
                  ? 'bg-white font-semibold text-[#14201A] shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                  : 'font-medium text-[#55605A] hover:text-[#14201A]',
              )}
            >
              {item.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={handleExport}
          disabled={!summary}
          className="inline-flex h-9 items-center gap-2 rounded-[10px] border border-[#DCE4DD] bg-white px-3.5 text-[13px] font-semibold text-[#14201A] transition-colors hover:bg-[#F1F5EE] disabled:opacity-50"
        >
          <Download className="h-4 w-4 text-[#55605A]" />
          Export
        </button>
      </div>

      {/* Pending withdrawals hero banner */}
      <div className="flex flex-wrap items-center justify-between gap-6 rounded-[16px] bg-[#083A25] px-6 py-5 text-white">
        <div className="min-w-0">
          <p className="text-[12px] text-[#9CB5A6]">Pending withdrawals</p>
          <div className="mt-1 flex flex-wrap items-baseline gap-2.5">
            <span className="font-heading text-[32px] font-bold leading-none tabular-nums">
              {formatNumber(pendingCount)}
            </span>
            <span className="text-[16px] font-bold text-[#F2B544] tabular-nums">
              ₹{pendingAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} to pay
            </span>
          </div>
          <p className="mt-2 text-[12.5px] text-[#B9CBBF]">
            {oldestPendingText}
            {summary?.pendingBankCount ? ` · ${summary.pendingBankCount} to bank accounts` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-6">
          <div>
            <p className="text-[12px] text-[#9CB5A6]">Today&apos;s payouts</p>
            <p className="font-heading mt-1 text-[20px] font-bold tabular-nums">
              ₹{formatINR(summary?.today?.payoutAmount ?? 0)}
            </p>
          </div>
          <div>
            <p className="text-[12px] text-[#9CB5A6]">Processing</p>
            <p className="font-heading mt-1 text-[20px] font-bold tabular-nums">
              {formatNumber(processingCount)}
            </p>
          </div>
          <Link
            to="/withdrawals?status=pending"
            className="inline-flex h-10 items-center gap-2 rounded-[10px] bg-[#F2B544] px-4 text-[13px] font-bold text-[#2B1D00] transition-colors hover:bg-[#E7A832]"
          >
            <CreditCard className="h-4 w-4" />
            Review withdrawals
          </Link>
        </div>
      </div>

      {/* 4 KPI cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-[14px] border border-[#DCE4DD] bg-white px-5 py-4">
          <p className="text-[13px] text-[#55605A]">Total wallet balance</p>
          <p className="font-heading mt-1.5 text-[28px] font-bold leading-tight text-[#14201A] tabular-nums">
            ₹{formatINR(summary?.totalWalletBalance ?? 0)}
          </p>
          <p className="mt-1.5 text-[12px] text-[#6B746E]">
            across {formatNumber(summary?.totalWallets ?? 0)} wallets
          </p>
        </div>

        <div className="rounded-[14px] border border-[#DCE4DD] bg-white px-5 py-4">
          <p className="text-[13px] text-[#55605A]">Total rewarded</p>
          <p className="font-heading mt-1.5 text-[28px] font-bold leading-tight text-[#14201A] tabular-nums">
            ₹{formatINR(summary?.totalRewarded ?? 0)}
          </p>
          <p className="mt-1.5 text-[12px] text-[#6B746E]">
            {rangeLabel} ₹{formatINR(summary?.rewardsInRange ?? 0)}
          </p>
        </div>

        <div className="rounded-[14px] border border-[#DCE4DD] bg-white px-5 py-4">
          <p className="text-[13px] text-[#55605A]">Total paid out</p>
          <p className="font-heading mt-1.5 text-[28px] font-bold leading-tight text-[#14201A] tabular-nums">
            ₹{formatINR(summary?.totalPaidOut ?? 0)}
          </p>
          <p className="mt-1.5 text-[12px] text-[#6B746E]">
            {rangeLabel} ₹{formatINR(completedAmount)}
          </p>
        </div>

        <div className="rounded-[14px] border border-[#DCE4DD] bg-white px-5 py-4">
          <p className="text-[13px] text-[#55605A]">Failed withdrawals</p>
          <p className="font-heading mt-1.5 text-[28px] font-bold leading-tight text-[#14201A] tabular-nums">
            {formatNumber(failedCount)}
          </p>
          <p className="mt-1.5 text-[12px] text-[#6B746E]">
            ₹{formatINR(failedAmount)} refunded to wallets
          </p>
        </div>
      </div>

      {/* Middle row: Daily payout trend + Withdrawals by status & Quick access */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="rounded-[14px] border border-[#DCE4DD] bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <h3 className="font-heading text-[16px] font-bold text-[#14201A]">Daily payout trend</h3>
            <span className="text-[12px] text-[#6B746E]">Amount paid per day · {rangeLabel}</span>
          </div>
          <div className="h-[260px] w-full">
            {trendData.length === 0 ? (
              <div className="flex h-full items-center justify-center text-[13px] text-[#6B746E]">
                No completed payouts in this period.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={trendData} margin={{ top: 8, right: 8, left: -4, bottom: 0 }}>
                  <CartesianGrid vertical={false} stroke="#EEF1EC" />
                  <XAxis
                    dataKey="date"
                    tick={{ fontSize: 11, fill: '#6B746E' }}
                    axisLine={false}
                    tickLine={false}
                    interval="preserveStartEnd"
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#6B746E' }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => `₹${v}`}
                  />
                  <Tooltip
                    formatter={(value) => [`₹${formatINR(Number(value ?? 0))}`, 'Paid out']}
                    contentStyle={{
                      borderRadius: 10,
                      border: '1px solid #DCE4DD',
                      fontSize: 12,
                    }}
                  />
                  <Bar dataKey="amount" radius={[4, 4, 0, 0]} maxBarSize={18}>
                    {trendData.map((_, idx) => (
                      <Cell key={idx} fill={idx === trendData.length - 1 ? '#F2B544' : '#166534'} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="space-y-4">
          {/* Withdrawals by status */}
          <div className="rounded-[14px] border border-[#DCE4DD] bg-white p-5">
            <div className="flex items-center justify-between gap-2 mb-4">
              <h3 className="font-heading text-[16px] font-bold text-[#14201A]">Withdrawals by status</h3>
              <span className="text-[11.5px] text-[#6B746E]">Count · amount</span>
            </div>
            <div className="space-y-3 text-[13px]">
              <div className="grid grid-cols-[minmax(0,1fr)_52px_88px] items-center gap-2">
                <span className="inline-flex items-center gap-2 text-[#14201A]">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#166534]" /> Completed
                </span>
                <span className="text-right text-[#6B746E] tabular-nums">{formatNumber(completedCount)}</span>
                <span className="text-right font-bold text-[#14201A] tabular-nums">₹{formatINR(completedAmount)}</span>
              </div>
              <div className="grid grid-cols-[minmax(0,1fr)_52px_88px] items-center gap-2">
                <span className="inline-flex items-center gap-2 text-[#14201A]">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#D99A1E]" /> Pending
                </span>
                <span className="text-right text-[#6B746E] tabular-nums">{formatNumber(pendingCount)}</span>
                <span className="text-right font-bold text-[#14201A] tabular-nums">₹{formatINR(pendingAmount)}</span>
              </div>
              <div className="grid grid-cols-[minmax(0,1fr)_52px_88px] items-center gap-2">
                <span className="inline-flex items-center gap-2 text-[#14201A]">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#5B7A9E]" /> Processing
                </span>
                <span className="text-right text-[#6B746E] tabular-nums">{formatNumber(processingCount)}</span>
                <span className="text-right font-bold text-[#14201A] tabular-nums">₹{formatINR(processingAmount)}</span>
              </div>
              <div className="grid grid-cols-[minmax(0,1fr)_52px_88px] items-center gap-2">
                <span className="inline-flex items-center gap-2 text-[#14201A]">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#C2410C]" /> Failed
                </span>
                <span className="text-right text-[#6B746E] tabular-nums">{formatNumber(failedCount)}</span>
                <span className="text-right font-bold text-[#14201A] tabular-nums">₹{formatINR(failedAmount)}</span>
              </div>
            </div>
          </div>

          {/* Quick access */}
          <div className="rounded-[14px] border border-[#DCE4DD] bg-white p-5">
            <h3 className="font-heading text-[16px] font-bold text-[#14201A] mb-3.5">Quick access</h3>
            <div className="space-y-2.5">
              <Link
                to="/withdrawals"
                className="flex items-center justify-between gap-3 rounded-[12px] border border-[#E6EBE5] px-3.5 py-3 transition-colors hover:bg-[#F8F7F2]"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-[#E5F2EA] text-[#00552F]">
                    <CreditCard className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-[13.5px] font-semibold text-[#14201A]">Withdrawals</p>
                    <p className="truncate text-[12px] text-[#6B746E]">
                      {formatNumber(pendingCount)} pending · ₹{formatINR(pendingAmount)}
                    </p>
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-[#8B958F]" />
              </Link>

              <Link
                to="/wallets"
                className="flex items-center justify-between gap-3 rounded-[12px] border border-[#E6EBE5] px-3.5 py-3 transition-colors hover:bg-[#F8F7F2]"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-[#E5F2EA] text-[#00552F]">
                    <Wallet className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-[13.5px] font-semibold text-[#14201A]">All wallets</p>
                    <p className="truncate text-[12px] text-[#6B746E]">
                      ₹{formatINR(summary?.totalWalletBalance ?? 0)} held
                    </p>
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-[#8B958F]" />
              </Link>

              <Link
                to="/users"
                className="flex items-center justify-between gap-3 rounded-[12px] border border-[#E6EBE5] px-3.5 py-3 transition-colors hover:bg-[#F8F7F2]"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-[#E5F2EA] text-[#00552F]">
                    <Users className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-[13.5px] font-semibold text-[#14201A]">View all users</p>
                    <p className="truncate text-[12px] text-[#6B746E]">
                      {totalUsers != null ? `${formatNumber(totalUsers)} users` : 'Browse directory'}
                    </p>
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-[#8B958F]" />
              </Link>
            </div>
          </div>
        </div>
      </div>

      {/* Oldest pending withdrawals table */}
      <div className="overflow-hidden rounded-[14px] border border-[#DCE4DD] bg-white">
        <div className="flex items-center justify-between gap-3 px-5 py-4">
          <h3 className="font-heading text-[16px] font-bold text-[#14201A]">Oldest pending withdrawals</h3>
          <Link
            to="/withdrawals?status=pending"
            className="text-[13px] font-semibold text-[#00552F] hover:underline"
          >
            View all {formatNumber(pendingCount)}
          </Link>
        </div>

        <div className="overflow-x-auto border-t border-[#EEF1EC]">
          <table className="w-full border-collapse text-[13.5px]">
            <thead>
              <tr className="border-b border-[#E6EBE5]">
                <th className="px-5 py-3 text-left text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6B746E]">User</th>
                <th className="px-4 py-3 text-right text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6B746E]">Amount</th>
                <th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6B746E]">Method</th>
                <th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6B746E]">Requested</th>
                <th className="px-5 py-3 text-right text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6B746E]">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF1EC]">
              {(summary?.oldestPendingWithdrawals ?? []).length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-5 py-10 text-center text-[#6B746E]">
                    All withdrawal requests are cleared.
                  </td>
                </tr>
              ) : (
                (summary?.oldestPendingWithdrawals ?? []).map((w) => (
                  <tr key={w.id} className="transition-colors hover:bg-[#FAFBF9]">
                    <td className="px-5 py-3.5">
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
                    <td className="px-4 py-3.5 text-[#3F4943]">
                      {formatMethod(w.payoutMethod, w.payoutDetails)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-[12.5px] text-[#3F4943]">
                      {shortDateTime(w.createdAt)}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <StatusPill variant="pending" label="Pending" />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}

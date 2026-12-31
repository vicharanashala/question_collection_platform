import { useState, useEffect, useMemo } from 'react'
import { Link } from 'react-router-dom'
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts'
import { adminApi, analyticsApi, lgdApi, getErrorMessage, type LgdState } from '@/services/api'
import { InlineSelectPill, relativeTimeShort } from '@/components/admin/AdminUi'
import { Button } from '@/components/atoms/button'
import { DashboardSkeleton } from '@/components/skeletons/skeleton'
import { cn, formatNumber, formatINR } from '@/lib/utils'
import {
  ArrowUp,
  ArrowDown,
  Download,
  ChevronRight,
  ClipboardCheck,
  CreditCard,
  Flag,
  Users,
} from 'lucide-react'
import { toast } from 'sonner'
import type { AdminStats, AnalyticsDashboard, ExportParams, SidebarCounts } from '@/types'

type RangeDays = 1 | 7 | 30 | 90

const RANGE_OPTIONS: { value: RangeDays; label: string; subtitle: string }[] = [
  { value: 1, label: 'Today', subtitle: 'today' },
  { value: 7, label: '7 days', subtitle: 'last 7 days' },
  { value: 30, label: '30 days', subtitle: 'last 30 days' },
  { value: 90, label: '90 days', subtitle: 'last 90 days' },
]

function formatTurnaround(minutes: number | null | undefined): string {
  if (minutes == null || Number.isNaN(minutes)) return '—'
  if (minutes < 60) return `${Math.round(minutes)}m`
  return `${(minutes / 60).toFixed(1)}h`
}

function formatAxisDate(dateStr: string): string {
  const d = new Date(`${dateStr}T00:00:00`)
  if (Number.isNaN(d.getTime())) return dateStr
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
}

function formatDomainLabel(domain: string): string {
  return domain
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
}

function actorInitials(name?: string | null): string {
  if (!name) return 'SY'
  const parts = name.trim().split(/\s+/)
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase()
}

// ─── KPI Card ─────────────────────────────────────────────────────────────────

function KpiCard({
  label,
  value,
  delta,
  deltaUnit = '%',
  invertDelta = false,
  note,
}: {
  label: string
  value: string | number
  delta?: number | null
  deltaUnit?: string
  invertDelta?: boolean
  note?: string
}) {
  const hasDelta = delta !== undefined && delta !== null && delta !== 0
  const isGood = hasDelta ? (invertDelta ? delta < 0 : delta > 0) : true
  const absDelta = hasDelta ? Math.abs(delta) : 0

  return (
    <div className="rounded-[14px] border border-[#DCE4DD] bg-white px-5 py-4 transition-colors hover:border-[#C4D6CA]">
      <p className="text-[13px] font-normal text-[#55605A]">{label}</p>
      <p className="font-heading mt-1.5 text-[28px] font-bold leading-[1.15] tracking-[-0.02em] text-[#14201A] tabular-nums">
        {typeof value === 'number' ? formatNumber(value) : value}
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[12px]">
        {hasDelta && (
          <span
            className={cn(
              'inline-flex items-center gap-0.5 font-semibold',
              isGood ? 'text-[#00552F]' : 'text-[#A3221B]',
            )}
          >
            {delta > 0 ? (
              <ArrowUp className="h-3 w-3" aria-hidden="true" />
            ) : (
              <ArrowDown className="h-3 w-3" aria-hidden="true" />
            )}
            {absDelta}
            {deltaUnit}
          </span>
        )}
        {note && <span className="text-[#6B746E]">{note}</span>}
      </div>
    </div>
  )
}

// ─── Export Data Dropdown ─────────────────────────────────────────────────────

function ExportDataButton({ days, state }: { days: number; state: string }) {
  const [open, setOpen] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [dataType, setDataType] = useState<ExportParams['dataType']>('questions')
  const [format, setFormat] = useState<'csv' | 'excel'>('csv')

  const handleExport = async () => {
    setExporting(true)
    const toDate = new Date()
    const fromDate = new Date(toDate.getTime() - days * 24 * 60 * 60 * 1000)
    const params: ExportParams = {
      dataType,
      fromDate: fromDate.toISOString(),
      toDate: toDate.toISOString(),
      ...(state ? { state } : {}),
    }
    try {
      if (format === 'csv') {
        await analyticsApi.downloadCSV({ ...params, format: 'csv' }, `${dataType}_last_${days}_days.csv`)
      } else {
        await analyticsApi.downloadExcel({ ...params, format: 'excel' }, `${dataType}_last_${days}_days.xlsx`)
      }
      toast.success(`Exported ${dataType} (${format.toUpperCase()})`)
    } catch (e) {
      toast.error(getErrorMessage(e, 'Export failed'))
    } finally {
      setExporting(false)
      setOpen(false)
    }
  }

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="inline-flex h-9 items-center gap-2 rounded-[10px] border border-[#DCE4DD] bg-white px-3.5 text-[13px] font-semibold text-[#14201A] transition-colors hover:bg-[#F1F5EE]"
      >
        <Download className="h-4 w-4 text-[#3F4943]" />
        Export data
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-20" onClick={() => setOpen(false)} />
          <div className="absolute right-0 top-11 z-30 w-72 rounded-[14px] border border-[#DCE4DD] bg-white p-4 shadow-lg space-y-4">
            <p className="text-[14px] font-semibold text-[#14201A]">Export data</p>
            <div>
              <p className="mb-1.5 text-[12px] font-medium text-[#55605A]">Dataset</p>
              <div className="grid grid-cols-2 gap-2">
                {(['questions', 'users', 'rewards', 'withdrawals'] as const).map((dt) => (
                  <button
                    key={dt}
                    type="button"
                    onClick={() => setDataType(dt)}
                    className={cn(
                      'rounded-lg border px-2.5 py-1.5 text-[12px] font-medium capitalize transition-colors',
                      dataType === dt
                        ? 'border-[#00552F] bg-[#E6F4EC] text-[#00552F]'
                        : 'border-[#DCE4DD] bg-white text-[#55605A] hover:bg-[#F1F5EE]',
                    )}
                  >
                    {dt}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <p className="mb-1.5 text-[12px] font-medium text-[#55605A]">Format</p>
              <div className="grid grid-cols-2 gap-2">
                {(['csv', 'excel'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setFormat(f)}
                    className={cn(
                      'rounded-lg border px-2.5 py-1.5 text-[12px] font-medium uppercase transition-colors',
                      format === f
                        ? 'border-[#00552F] bg-[#E6F4EC] text-[#00552F]'
                        : 'border-[#DCE4DD] bg-white text-[#55605A] hover:bg-[#F1F5EE]',
                    )}
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>
            <Button
              size="sm"
              className="w-full bg-[#00552F] text-white hover:bg-[#004425]"
              onClick={handleExport}
              disabled={exporting}
            >
              {exporting ? 'Preparing…' : `Download ${format.toUpperCase()}`}
            </Button>
          </div>
        </>
      )}
    </div>
  )
}

// ─── Ranked Horizontal Bar List ───────────────────────────────────────────────

function HorizontalBarList({
  title,
  items,
  emptyText,
}: {
  title: string
  items: { label: string; count: number }[]
  emptyText: string
}) {
  const max = Math.max(1, ...items.map((i) => i.count))
  return (
    <div className="rounded-[14px] border border-[#DCE4DD] bg-white p-5">
      <h3 className="font-heading text-[15px] font-bold text-[#14201A] mb-4">{title}</h3>
      {items.length === 0 ? (
        <p className="py-8 text-center text-[13px] text-[#6B746E]">{emptyText}</p>
      ) : (
        <div className="space-y-3">
          {items.map((item) => {
            const pct = Math.max(4, Math.round((item.count / max) * 100))
            return (
              <div key={item.label} className="grid grid-cols-[120px_1fr_auto] items-center gap-3">
                <span className="truncate text-[13px] text-[#3F4943]" title={item.label}>
                  {item.label}
                </span>
                <div className="h-[10px] w-full overflow-hidden rounded-full bg-[#EDF1EB]">
                  <div
                    className="h-full rounded-full bg-[#1C6E48] transition-all duration-300"
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <span className="min-w-[44px] text-right text-[13px] font-semibold text-[#14201A] tabular-nums">
                  {formatNumber(item.count)}
                </span>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

// ─── Main Dashboard ───────────────────────────────────────────────────────────

export function AdminDashboardPage() {
  const [rangeDays, setRangeDays] = useState<RangeDays>(30)
  const [selectedState, setSelectedState] = useState('')
  const [states, setStates] = useState<LgdState[]>([])
  const [stats, setStats] = useState<AdminStats | null>(null)
  const [analytics, setAnalytics] = useState<AnalyticsDashboard | null>(null)
  const [sidebarCounts, setSidebarCounts] = useState<SidebarCounts | null>(null)
  const [loading, setLoading] = useState(true)
  const [analyticsLoading, setAnalyticsLoading] = useState(true)

  useEffect(() => {
    lgdApi
      .getStates()
      .then((res) => setStates(res.states))
      .catch(() => { /* ignore */ })

    Promise.all([
      adminApi.getStats().then(setStats),
      adminApi.getSidebarCounts().then(setSidebarCounts).catch(() => null),
    ])
      .catch((e) => toast.error(getErrorMessage(e, 'Failed to load dashboard stats')))
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    let cancelled = false
    setAnalyticsLoading(true)
    analyticsApi
      .getDashboard({
        days: rangeDays,
        ...(selectedState ? { state: selectedState } : {}),
      })
      .then((data) => {
        if (!cancelled) {
          setAnalytics(data)
          if (data.needsAttention) setSidebarCounts(data.needsAttention)
        }
      })
      .catch((e) => {
        if (!cancelled) toast.error(getErrorMessage(e, 'Failed to load analytics'))
      })
      .finally(() => {
        if (!cancelled) setAnalyticsLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [rangeDays, selectedState])

  const rangeMeta = RANGE_OPTIONS.find((r) => r.value === rangeDays) ?? RANGE_OPTIONS[2]
  const u = analytics?.users
  const q = analytics?.questions
  const r = analytics?.rewards
  const attention = analytics?.needsAttention ?? sidebarCounts

  const statusBreakdown = useMemo(() => {
    const approved = q?.summary.approved ?? stats?.dashboard.approvedQuestions ?? 0
    const pending = q?.summary.pending ?? stats?.dashboard.pendingQuestions ?? 0
    const rejected = q?.summary.rejected ?? stats?.dashboard.rejectedQuestions ?? 0
    const duplicate = q?.summary.duplicate ?? 0
    const total = Math.max(1, approved + pending + rejected + duplicate)
    return [
      { key: 'Approved', count: approved, pct: Math.round((approved / total) * 100), color: '#00552F' },
      { key: 'Pending', count: pending, pct: Math.round((pending / total) * 100), color: '#D99B16' },
      { key: 'Rejected', count: rejected, pct: Math.round((rejected / total) * 100), color: '#BC4419' },
      { key: 'Duplicate', count: duplicate, pct: Math.round((duplicate / total) * 100), color: '#7E8782' },
    ]
  }, [q, stats])

  const domainItems = useMemo(
    () =>
      (q?.domainBreakdown ?? []).slice(0, 6).map((d) => ({
        label: formatDomainLabel(d.domain),
        count: d.count,
      })),
    [q],
  )

  const cropItems = useMemo(
    () =>
      (q?.cropBreakdown ?? []).slice(0, 6).map((c) => ({
        label: formatDomainLabel(c.cropType),
        count: c.count,
      })),
    [q],
  )

  const roleRows = useMemo(() => {
    const dist = new Map((stats?.roleDistribution ?? []).map((x) => [x.role, x.count]))
    return [
      { label: 'Farmers & users', count: dist.get('user') ?? 0 },
      { label: 'Curators', count: dist.get('curator') ?? 0 },
      { label: 'Distributors', count: dist.get('distributor') ?? 0 },
      { label: 'Finance', count: dist.get('finance') ?? 0 },
      { label: 'Admins', count: dist.get('admin') ?? 0 },
      { label: 'Super admins', count: dist.get('super_admin') ?? 0 },
    ]
  }, [stats])

  const recentActivity = (analytics?.recentActivity ?? stats?.recentActivity ?? []).slice(0, 5)

  const trendData = useMemo(
    () =>
      (q?.dailyVolume ?? []).map((row) => ({
        date: row.date,
        label: formatAxisDate(row.date),
        submitted: row.submitted,
      })),
    [q],
  )

  const turnaroundDeltaHrs =
    analytics?.turnaroundDeltaMinutes != null
      ? Number((analytics.turnaroundDeltaMinutes / 60).toFixed(1))
      : null

  const attentionCards = [
    {
      to: '/reviews',
      icon: ClipboardCheck,
      title: 'Review queue',
      sub: attention?.oldestPendingHours
        ? `Oldest waiting ${attention.oldestPendingHours}h`
        : 'All caught up',
      count: attention?.pendingReviews ?? stats?.dashboard.pendingQuestions ?? 0,
    },
    {
      to: '/withdrawals',
      icon: CreditCard,
      title: 'Pending withdrawals',
      sub: `₹${formatINR(attention?.pendingWithdrawalsAmount ?? 0)} to pay out`,
      count: attention?.pendingWithdrawals ?? r?.withdrawals.pending ?? 0,
    },
    {
      to: '/reports',
      icon: Flag,
      title: 'Open reports',
      sub: attention?.openReportsOlderThan48h
        ? `${attention.openReportsOlderThan48h} older than 48h`
        : 'No overdue tickets',
      count: attention?.openReports ?? 0,
    },
    {
      to: '/users?status=pending',
      icon: Users,
      title: 'Users awaiting verification',
      sub: 'Profiles submitted',
      count: attention?.awaitingVerification ?? stats?.dashboard.pendingUsers ?? 0,
    },
  ]

  if (loading) return <DashboardSkeleton />

  const avgReward =
    (q?.summary.approved ?? 0) > 0 && analytics
      ? (analytics.totalRewarded / (q?.summary.approved ?? 1)).toFixed(1)
      : '0'

  return (
    <div className="space-y-5">
      {/* Top Controls Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center rounded-[11px] bg-[#ECEBE3] p-1">
          {RANGE_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => setRangeDays(opt.value)}
              className={cn(
                'rounded-[8px] px-3.5 py-1.5 text-[13px] transition-all',
                rangeDays === opt.value
                  ? 'bg-white font-semibold text-[#14201A] shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                  : 'font-medium text-[#55605A] hover:text-[#14201A]',
              )}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2.5">
          <InlineSelectPill
            prefix="States"
            value={selectedState}
            onChange={setSelectedState}
            ariaLabel="Filter dashboard by state"
            options={[
              { value: '', label: 'All states' },
              ...states.map((s) => ({ value: s.name, label: s.name })),
            ]}
          />
          <ExportDataButton days={rangeDays} state={selectedState} />
        </div>
      </div>

      {/* KPI Grid (2 rows of 4) */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Total users"
          value={analytics?.totalRegisteredUsers ?? stats?.dashboard.totalUsers ?? 0}
          delta={u?.signupGrowth ?? null}
          note={`vs ${rangeMeta.subtitle}`}
        />
        <KpiCard
          label="New registrations"
          value={u?.newUsers ?? 0}
          delta={u?.signupGrowth ?? null}
          note={`vs ${rangeMeta.subtitle}`}
        />
        <KpiCard
          label="Daily active"
          value={u?.dau ?? 0}
          note={`Monthly active ${formatNumber(u?.mau ?? 0)}`}
        />
        <KpiCard
          label="Questions submitted"
          value={q?.summary.total ?? 0}
          delta={q?.summary.growthRate ?? null}
          note={rangeMeta.subtitle}
        />
        <KpiCard
          label="Pending questions"
          value={attention?.pendingReviews ?? q?.summary.pending ?? 0}
          note="in review queue"
        />
        <KpiCard
          label="Approval rate"
          value={`${q?.summary.approvalRate ?? 0}%`}
          delta={analytics?.approvalRateDelta ?? null}
          deltaUnit=" pts"
          note={`vs ${rangeMeta.subtitle}`}
        />
        <KpiCard
          label="Rewards paid"
          value={`₹${formatINR(analytics?.totalRewarded ?? 0)}`}
          delta={analytics?.rewardsGrowth ?? null}
          note={`Avg ₹${avgReward} per question`}
        />
        <KpiCard
          label="Avg review turnaround"
          value={formatTurnaround(analytics?.avgReviewTurnaroundMinutes)}
          delta={turnaroundDeltaHrs}
          deltaUnit="h"
          invertDelta
          note={
            turnaroundDeltaHrs != null && turnaroundDeltaHrs !== 0
              ? turnaroundDeltaHrs < 0
                ? 'faster than last period'
                : 'slower than last period'
              : 'submission to decision'
          }
        />
      </div>

      {/* Charts Row: Daily Submission Trend + Questions by Status */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(300px,1fr)]">
        <div className="rounded-[14px] border border-[#DCE4DD] bg-white p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-heading text-[15px] font-bold text-[#14201A]">
              Daily submission trend
            </h3>
            <span className="text-[12px] text-[#6B746E]">
              Questions per day · {rangeMeta.subtitle}
            </span>
          </div>
          {analyticsLoading ? (
            <div className="flex h-[220px] items-center justify-center text-[13px] text-[#6B746E]">
              Loading trend…
            </div>
          ) : trendData.length === 0 ? (
            <div className="flex h-[220px] items-center justify-center text-[13px] text-[#6B746E]">
              No submission data for this period
            </div>
          ) : (
            <div className="h-[230px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={trendData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                  <defs>
                    <linearGradient id="annadathaTrendFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#00552F" stopOpacity={0.14} />
                      <stop offset="100%" stopColor="#00552F" stopOpacity={0.01} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="#EDF1EB" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: '#6B746E' }}
                    axisLine={{ stroke: '#E6EBE5' }}
                    tickLine={false}
                    minTickGap={28}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#6B746E' }}
                    axisLine={false}
                    tickLine={false}
                    allowDecimals={false}
                  />
                  <Tooltip
                    contentStyle={{
                      borderRadius: 10,
                      border: '1px solid #DCE4DD',
                      backgroundColor: '#FFFFFF',
                      fontSize: 12,
                      color: '#14201A',
                    }}
                    formatter={(val: unknown) => [formatNumber(Number(val ?? 0)), 'Questions']}
                  />
                  <Area
                    type="monotone"
                    dataKey="submitted"
                    stroke="#00552F"
                    strokeWidth={2}
                    fill="url(#annadathaTrendFill)"
                    activeDot={{ r: 4, fill: '#00552F', stroke: '#FFFFFF', strokeWidth: 2 }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="rounded-[14px] border border-[#DCE4DD] bg-white p-5">
          <h3 className="font-heading text-[15px] font-bold text-[#14201A] mb-4">
            Questions by status
          </h3>
          {/* Segmented horizontal bar */}
          <div className="mb-5 flex h-3 w-full overflow-hidden rounded-full bg-[#EDF1EB]">
            {statusBreakdown.map((seg) =>
              seg.pct > 0 ? (
                <div
                  key={seg.key}
                  style={{ width: `${seg.pct}%`, backgroundColor: seg.color }}
                  className="h-full border-r border-white last:border-r-0 transition-all duration-300"
                  title={`${seg.key}: ${formatNumber(seg.count)} (${seg.pct}%)`}
                />
              ) : null,
            )}
          </div>
          <div className="space-y-3.5">
            {statusBreakdown.map((row) => (
              <div key={row.key} className="flex items-center justify-between text-[13.5px]">
                <span className="flex items-center gap-2.5 text-[#3F4943]">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-[3px]"
                    style={{ backgroundColor: row.color }}
                    aria-hidden="true"
                  />
                  {row.key}
                </span>
                <span className="flex items-center gap-3 tabular-nums">
                  <span className="font-bold text-[#14201A]">{formatNumber(row.count)}</span>
                  <span className="w-9 text-right text-[12px] text-[#6B746E]">{row.pct}%</span>
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Breakdown Row: By domain + Top crops + Platform roles */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <HorizontalBarList
          title="By domain"
          items={domainItems}
          emptyText="No domain data for this period"
        />
        <HorizontalBarList
          title="Top crops"
          items={cropItems}
          emptyText="No crop data for this period"
        />
        <div className="rounded-[14px] border border-[#DCE4DD] bg-white p-5">
          <h3 className="font-heading text-[15px] font-bold text-[#14201A] mb-4">
            Platform roles
          </h3>
          <div className="space-y-3">
            {roleRows.map((row) => (
              <div key={row.label} className="flex items-center justify-between text-[13.5px]">
                <span className="text-[#3F4943]">{row.label}</span>
                <span className="font-bold text-[#14201A] tabular-nums">
                  {formatNumber(row.count)}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Bottom Row: Recent activity + Needs attention */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(300px,1fr)]">
        <div className="rounded-[14px] border border-[#DCE4DD] bg-white p-5">
          <div className="mb-4 flex items-center justify-between gap-2">
            <h3 className="font-heading text-[15px] font-bold text-[#14201A]">
              Recent activity
            </h3>
            <Link
              to="/audit-logs"
              className="text-[13px] font-semibold text-[#00552F] hover:underline"
            >
              View audit log
            </Link>
          </div>
          {recentActivity.length === 0 ? (
            <p className="py-10 text-center text-[13px] text-[#6B746E]">
              No recent staff activity yet.
            </p>
          ) : (
            <div className="divide-y divide-[#EEF1EC]">
              {recentActivity.map((entry) => (
                <div key={entry.id} className="flex items-center gap-3 py-3 first:pt-1 last:pb-1">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#F1F5EE] text-[11px] font-bold text-[#3F4943]">
                    {actorInitials(entry.performedBy)}
                  </div>
                  <p className="min-w-0 flex-1 truncate text-[13.5px] text-[#3F4943]">
                    <span className="font-semibold text-[#14201A]">
                      {entry.performedBy}
                      {entry.actorRole ? ` (${entry.actorRole.replace(/_/g, ' ')})` : ''}
                    </span>{' '}
                    {entry.description}
                  </p>
                  <span className="shrink-0 text-[12px] text-[#6B746E] tabular-nums">
                    {relativeTimeShort(entry.performedAt)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-[14px] border border-[#DCE4DD] bg-white p-5">
          <h3 className="font-heading text-[15px] font-bold text-[#14201A] mb-4">
            Needs attention
          </h3>
          <div className="space-y-2.5">
            {attentionCards.map(({ to, icon: Icon, title, sub, count }) => (
              <Link
                key={to}
                to={to}
                className="group flex items-center gap-3 rounded-[12px] border border-[#E5EAE4] bg-white p-3 transition-colors hover:border-[#C4D6CA] hover:bg-[#FAFBF9]"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-[#FDF3DC] text-[#A87209]">
                  <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13.5px] font-semibold text-[#14201A]">{title}</p>
                  <p className="truncate text-[12px] text-[#6B746E]">{sub}</p>
                </div>
                <span className="font-heading text-[20px] font-bold text-[#14201A] tabular-nums">
                  {formatNumber(count)}
                </span>
                <ChevronRight
                  className="h-4 w-4 shrink-0 text-[#8B958F] transition-transform group-hover:translate-x-0.5 group-hover:text-[#14201A]"
                  aria-hidden="true"
                />
              </Link>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

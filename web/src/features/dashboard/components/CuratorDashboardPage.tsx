import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts'
import {
  Clock,
  CheckSquare,
  Pause,
  Sprout,
  Flag,
  ChevronRight,
  ArrowUp,
} from 'lucide-react'
import { curatorApi, getErrorMessage } from '@/services/api'
import { useAuth } from '@/stores/AuthContext'
import { formatNumber } from '@/lib/utils'
import { toast } from 'sonner'
import type { CuratorReviewerStats, CuratorStats } from '@/types'

function formatDuration(minutes?: number | null): string {
  if (minutes == null || !Number.isFinite(minutes) || minutes <= 0) return '—'
  if (minutes < 1) return `${Math.max(1, Math.round(minutes * 60))}s`
  const totalSec = Math.round(minutes * 60)
  const mins = Math.floor(totalSec / 60)
  const secs = totalSec % 60
  if (mins >= 60) {
    const hrs = Math.floor(mins / 60)
    const rem = mins % 60
    return rem > 0 ? `${hrs}h ${rem}m` : `${hrs}h`
  }
  return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`
}

function formatDayLabel(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
}

export function CuratorDashboardPage() {
  const { user } = useAuth()
  const [stats, setStats] = useState<CuratorStats | null>(null)
  const [myStats, setMyStats] = useState<CuratorReviewerStats | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    const to = new Date()
    const from = new Date(to)
    from.setDate(from.getDate() - 30)
    from.setHours(0, 0, 0, 0)

    Promise.all([
      curatorApi.getCuratorStats({
        fromDate: from.toISOString(),
        toDate: to.toISOString(),
      }),
      user?.id
        ? curatorApi.getMyStats(user.id).catch(() => null)
        : Promise.resolve(null),
    ])
      .then(([s, ms]) => {
        if (!active) return
        setStats(s)
        setMyStats(ms)
      })
      .catch((e) => {
        if (active) toast.error(getErrorMessage(e, 'Failed to load curator dashboard'))
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [user?.id])

  const firstName = (user?.name || 'Curator').trim().split(/\s+/)[0]
  const summary = stats?.summary
  const today = myStats?.today

  const chartData = useMemo(
    () =>
      (stats?.dailyVolume ?? []).map((row) => ({
        date: formatDayLabel(row.date),
        submitted: Number(row.submitted ?? 0),
        approved: Number(row.approved ?? 0),
        rejected: Number(row.rejected ?? 0),
      })),
    [stats?.dailyVolume],
  )

  const pendingCount = summary?.pendingQuestions ?? 0
  const heldCount = summary?.heldQuestions ?? 0
  const dupQueueCount = summary?.possibleDuplicateCount ?? 0
  const queueTotalForBar = Math.max(1, pendingCount + heldCount + dupQueueCount)

  const topCrops = (stats?.cropBreakdown ?? []).slice(0, 6)
  const maxCrop = Math.max(1, ...topCrops.map((c) => c.count))

  const topStates = (stats?.stateBreakdown ?? []).slice(0, 6)
  const maxState = Math.max(1, ...topStates.map((s) => s.count))

  const slaBreachCount = summary?.slaBreachCount ?? 0
  const oldestPendingHours = summary?.oldestPendingHours ?? 0

  if (loading && !stats) {
    return (
      <div className="space-y-4">
        <div className="h-[68px] animate-pulse rounded-[14px] bg-[#ECEBE3]" />
        <div className="h-[118px] animate-pulse rounded-[16px] bg-[#083A25]/15" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-[108px] animate-pulse rounded-[14px] bg-white border border-[#DCE4DD]" />
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-5">
      {/* SLA breach warning banner */}
      {slaBreachCount > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-[14px] border border-[#F0D59C] bg-[#FDF5E3] px-5 py-3.5">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#F2B544] text-[#2B1D00]">
              <Clock className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="text-[14px] font-bold text-[#4A3200]">SLA breach warning</p>
              <p className="text-[13px] text-[#6B5016]">
                {formatNumber(slaBreachCount)} question{slaBreachCount === 1 ? '' : 's'} have waited more than 24 hours. The oldest has waited {formatNumber(oldestPendingHours)} hours.
              </p>
            </div>
          </div>
          <Link
            to="/reviews?sortOrder=ASC"
            className="inline-flex h-10 shrink-0 items-center gap-2 rounded-[10px] bg-[#F2B544] px-4 text-[13px] font-bold text-[#2B1D00] transition-colors hover:bg-[#E7A832]"
          >
            <CheckSquare className="h-4 w-4" />
            Review oldest first
          </Link>
        </div>
      )}

      {/* Your day hero banner */}
      <div className="rounded-[16px] bg-[#083A25] px-6 py-5 text-white">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-4">
          <h2 className="font-heading text-[18px] font-bold tracking-[-0.01em] text-white">
            Your day, {firstName}
          </h2>
          <p className="text-[12.5px] text-[#B9CBBF]">
            {user?.languagePreference ? `Language: ${user.languagePreference}` : 'Review workspace'}
          </p>
        </div>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
          <div>
            <p className="text-[12px] text-[#9CB5A6]">Reviewed today</p>
            <p className="font-heading mt-1 text-[28px] font-bold leading-none tabular-nums">
              {formatNumber(today?.total ?? 0)}
            </p>
          </div>
          <div>
            <p className="text-[12px] text-[#9CB5A6]">Approved</p>
            <p className="font-heading mt-1 text-[28px] font-bold leading-none tabular-nums">
              {formatNumber(today?.approved ?? 0)}
            </p>
          </div>
          <div>
            <p className="text-[12px] text-[#9CB5A6]">Rejected</p>
            <p className="font-heading mt-1 text-[28px] font-bold leading-none tabular-nums">
              {formatNumber(today?.rejected ?? 0)}
            </p>
          </div>
          <div>
            <p className="text-[12px] text-[#9CB5A6]">On hold</p>
            <p className="font-heading mt-1 text-[28px] font-bold leading-none tabular-nums">
              {formatNumber(today?.held ?? 0)}
            </p>
          </div>
          <div>
            <p className="text-[12px] text-[#9CB5A6]">Avg time per question</p>
            <p className="font-heading mt-1 text-[28px] font-bold leading-none tabular-nums">
              {formatDuration(today?.avgReviewTurnaroundMinutes ?? summary?.avgReviewTurnaroundMinutes)}
            </p>
          </div>
        </div>
      </div>

      {/* 4 KPI cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-[14px] border border-[#DCE4DD] bg-white px-5 py-4">
          <p className="text-[13px] text-[#55605A]">All questions</p>
          <p className="font-heading mt-1.5 text-[28px] font-bold leading-tight text-[#14201A] tabular-nums">
            {formatNumber(summary?.totalQuestions ?? 0)}
          </p>
          <p className="mt-1.5 inline-flex items-center gap-1 text-[12px] text-[#6B746E]">
            {summary && summary.growthRate !== 0 && (
              <span className={summary.growthRate > 0 ? 'inline-flex items-center font-semibold text-[#00552F]' : 'inline-flex items-center font-semibold text-[#A3221B]'}>
                <ArrowUp className={summary.growthRate < 0 ? 'h-3 w-3 rotate-180' : 'h-3 w-3'} />
                {Math.abs(summary.growthRate)}%
              </span>
            )}
            <span>total submitted</span>
          </p>
        </div>

        <div className="rounded-[14px] border border-[#DCE4DD] bg-white px-5 py-4">
          <p className="text-[13px] text-[#55605A]">Approved</p>
          <p className="font-heading mt-1.5 text-[28px] font-bold leading-tight text-[#14201A] tabular-nums">
            {formatNumber(summary?.approvedQuestions ?? 0)}
          </p>
          <p className="mt-1.5 text-[12px] text-[#6B746E]">
            {summary?.approvalRate ?? 0}% approval rate
          </p>
        </div>

        <div className="rounded-[14px] border border-[#DCE4DD] bg-white px-5 py-4">
          <p className="text-[13px] text-[#55605A]">Rejected</p>
          <p className="font-heading mt-1.5 text-[28px] font-bold leading-tight text-[#14201A] tabular-nums">
            {formatNumber(summary?.rejectedQuestions ?? 0)}
          </p>
          <p className="mt-1.5 text-[12px] text-[#6B746E]">
            incl. {formatNumber(summary?.duplicateCount ?? 0)} duplicates
          </p>
        </div>

        <div className="rounded-[14px] border border-[#DCE4DD] bg-white px-5 py-4">
          <p className="text-[13px] text-[#55605A]">Review queue</p>
          <p className="font-heading mt-1.5 text-[28px] font-bold leading-tight text-[#14201A] tabular-nums">
            {formatNumber(summary?.pendingQuestions ?? 0)}
          </p>
          <p className="mt-1.5 text-[12px] text-[#6B746E]">awaiting action</p>
        </div>
      </div>

      {/* Middle row: Line chart + Queue by status & Quick actions */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="rounded-[14px] border border-[#DCE4DD] bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h3 className="font-heading text-[16px] font-bold text-[#14201A]">Daily submission volume</h3>
            <p className="text-[12px] text-[#6B746E]">Last 30 days · submitted, approved, rejected</p>
          </div>
          <div className="flex flex-wrap items-center gap-4 mb-4 text-[12px] text-[#3F4943]">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2.5 rounded-full bg-[#2563EB]" /> Submitted
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2.5 rounded-full bg-[#059669]" /> Approved
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2.5 rounded-full bg-[#EA580C]" /> Rejected
            </span>
          </div>
          <div className="h-[270px] w-full">
            {chartData.length === 0 ? (
              <div className="flex h-full items-center justify-center text-[13px] text-[#6B746E]">
                No submission volume data for this period.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartData} margin={{ top: 8, right: 16, left: -12, bottom: 0 }}>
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
                  />
                  <Tooltip
                    contentStyle={{
                      borderRadius: 10,
                      border: '1px solid #DCE4DD',
                      fontSize: 12,
                      boxShadow: '0 4px 12px rgba(0,0,0,0.06)',
                    }}
                  />
                  <Line type="monotone" dataKey="submitted" name="Submitted" stroke="#2563EB" strokeWidth={2} dot={false} />
                  <Line type="monotone" dataKey="approved" name="Approved" stroke="#059669" strokeWidth={2} dot={false} />
                  <Line type="monotone" dataKey="rejected" name="Rejected" stroke="#EA580C" strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="space-y-4">
          {/* Queue by status */}
          <div className="rounded-[14px] border border-[#DCE4DD] bg-white p-5">
            <h3 className="font-heading text-[16px] font-bold text-[#14201A]">Queue by status</h3>
            <div className="mt-3.5 flex h-2.5 w-full overflow-hidden rounded-full bg-[#ECEBE3] gap-[2px]">
              {pendingCount > 0 && (
                <div
                  className="h-full bg-[#D99A1E]"
                  style={{ width: `${(pendingCount / queueTotalForBar) * 100}%` }}
                />
              )}
              {heldCount > 0 && (
                <div
                  className="h-full bg-[#5B7A9E]"
                  style={{ width: `${(heldCount / queueTotalForBar) * 100}%` }}
                />
              )}
              {dupQueueCount > 0 && (
                <div
                  className="h-full bg-[#7C847E]"
                  style={{ width: `${(dupQueueCount / queueTotalForBar) * 100}%` }}
                />
              )}
            </div>
            <div className="mt-4 space-y-3 text-[13px]">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-2 text-[#3F4943]">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#D99A1E]" /> Pending review
                </span>
                <span className="font-bold text-[#14201A] tabular-nums">{formatNumber(pendingCount)}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-2 text-[#3F4943]">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#5B7A9E]" /> On hold
                </span>
                <span className="font-bold text-[#14201A] tabular-nums">{formatNumber(heldCount)}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-2 text-[#3F4943]">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#7C847E]" /> Possible duplicate
                </span>
                <span className="font-bold text-[#14201A] tabular-nums">{formatNumber(dupQueueCount)}</span>
              </div>
            </div>
          </div>

          {/* Quick actions */}
          <div className="rounded-[14px] border border-[#DCE4DD] bg-white p-5">
            <h3 className="font-heading text-[16px] font-bold text-[#14201A] mb-3.5">Quick actions</h3>
            <div className="space-y-2.5">
              <Link
                to="/reviews"
                className="flex items-center justify-between gap-3 rounded-[12px] border border-[#E6EBE5] bg-white px-3.5 py-3 transition-colors hover:bg-[#F8F7F2]"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-[#E5F2EA] text-[#00552F]">
                    <CheckSquare className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-[13.5px] font-semibold text-[#14201A]">Start reviewing</p>
                    <p className="truncate text-[12px] text-[#6B746E]">{formatNumber(pendingCount)} awaiting action</p>
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-[#8B958F]" />
              </Link>

              <Link
                to="/reviews?status=held"
                className="flex items-center justify-between gap-3 rounded-[12px] border border-[#E6EBE5] bg-white px-3.5 py-3 transition-colors hover:bg-[#F8F7F2]"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-[#EBF1F6] text-[#45688B]">
                    <Pause className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-[13.5px] font-semibold text-[#14201A]">Questions on hold</p>
                    <p className="truncate text-[12px] text-[#6B746E]">{formatNumber(heldCount)} to revisit</p>
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-[#8B958F]" />
              </Link>

              <Link
                to="/agri-entities"
                className="flex items-center justify-between gap-3 rounded-[12px] border border-[#E6EBE5] bg-white px-3.5 py-3 transition-colors hover:bg-[#F8F7F2]"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-[#E5F2EA] text-[#00552F]">
                    <Sprout className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-[13.5px] font-semibold text-[#14201A]">Agri entities to verify</p>
                    <p className="truncate text-[12px] text-[#6B746E]">
                      {formatNumber(summary?.pendingEntitiesCount ?? 0)} pending records
                    </p>
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-[#8B958F]" />
              </Link>

              <Link
                to="/reports"
                className="flex items-center justify-between gap-3 rounded-[12px] border border-[#E6EBE5] bg-white px-3.5 py-3 transition-colors hover:bg-[#F8F7F2]"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-[#E5F2EA] text-[#00552F]">
                    <Flag className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-[13.5px] font-semibold text-[#14201A]">Reports</p>
                    <p className="truncate text-[12px] text-[#6B746E]">
                      {formatNumber(summary?.rejectedQuestionReportsCount ?? summary?.openReportsCount ?? 0)} open tickets
                    </p>
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-[#8B958F]" />
              </Link>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom row: Top crops & Top states by volume */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-[14px] border border-[#DCE4DD] bg-white p-5">
          <div className="flex items-center justify-between gap-2 mb-4">
            <h3 className="font-heading text-[16px] font-bold text-[#14201A]">Top crops</h3>
            <span className="text-[12px] text-[#6B746E]">Questions submitted</span>
          </div>
          {topCrops.length === 0 ? (
            <p className="py-6 text-center text-[13px] text-[#6B746E]">No crop data available.</p>
          ) : (
            <div className="space-y-3">
              {topCrops.map((crop) => (
                <div key={crop.cropType} className="grid grid-cols-[110px_minmax(0,1fr)_52px] items-center gap-3 text-[13px]">
                  <span className="truncate text-[#14201A]">{crop.cropType || 'Unknown'}</span>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#EFECE3]">
                    <div
                      className="h-full rounded-full bg-[#1D6FE0]"
                      style={{ width: `${Math.max(4, (crop.count / maxCrop) * 100)}%` }}
                    />
                  </div>
                  <span className="text-right font-bold text-[#14201A] tabular-nums">{formatNumber(crop.count)}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-[14px] border border-[#DCE4DD] bg-white p-5">
          <div className="flex items-center justify-between gap-2 mb-4">
            <h3 className="font-heading text-[16px] font-bold text-[#14201A]">Top states by volume</h3>
            <span className="text-[12px] text-[#6B746E]">Questions submitted</span>
          </div>
          {topStates.length === 0 ? (
            <p className="py-6 text-center text-[13px] text-[#6B746E]">No state data available.</p>
          ) : (
            <div className="space-y-3">
              {topStates.map((st) => (
                <div key={st.state} className="grid grid-cols-[120px_minmax(0,1fr)_52px] items-center gap-3 text-[13px]">
                  <span className="truncate text-[#14201A]">{st.state || 'Unknown'}</span>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#EFECE3]">
                    <div
                      className="h-full rounded-full bg-[#1D6FE0]"
                      style={{ width: `${Math.max(4, (st.count / maxState) * 100)}%` }}
                    />
                  </div>
                  <span className="text-right font-bold text-[#14201A] tabular-nums">{formatNumber(st.count)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

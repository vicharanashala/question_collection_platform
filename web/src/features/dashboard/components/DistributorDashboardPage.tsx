import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { RefreshCw, Send, Map as MapIcon, ListChecks, ChevronRight } from 'lucide-react'
import { distributor, getErrorMessage } from '@/services/api'
import { cn, formatNumber } from '@/lib/utils'
import { toast } from 'sonner'
import type { DistributorStats } from '@/types'

function tileTone(count: number): { bg: string; text: string; sub: string } {
  if (count <= 0) return { bg: 'bg-[#ECEAE2]', text: 'text-[#3F4943]', sub: 'text-[#6B746E]' }
  if (count < 50) return { bg: 'bg-[#CFE3FB]', text: 'text-[#14201A]', sub: 'text-[#14201A]' }
  if (count < 150) return { bg: 'bg-[#7CB5EC]', text: 'text-[#14201A]', sub: 'text-[#14201A]' }
  if (count < 300) return { bg: 'bg-[#1E6CCB]', text: 'text-white', sub: 'text-white/95' }
  return { bg: 'bg-[#0B3C7D]', text: 'text-white', sub: 'text-white/95' }
}

export function DistributorDashboardPage() {
  const navigate = useNavigate()
  const [stats, setStats] = useState<DistributorStats | null>(null)
  const [states, setStates] = useState<string[]>([])
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [s, st] = await Promise.all([
        distributor.getStats(),
        distributor.listIndianStates(),
      ])
      setStats(s)
      setStates(st.states ?? [])
    } catch (e) {
      toast.error(getErrorMessage(e, 'Failed to load distributor dashboard'))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const countByState = useMemo(() => {
    const map = new Map<string, number>()
    for (const row of stats?.byState ?? []) {
      map.set(row.state, Number(row.count ?? 0))
    }
    return map
  }, [stats?.byState])

  const allStates = states.length > 0 ? states : (stats?.byState ?? []).map((b) => b.state)
  const totalStates = stats?.indianStatesTotal || allStates.length || 36
  const coveredCount = allStates.filter((s) => (countByState.get(s) ?? 0) > 0).length
  const uncoveredStates = stats?.uncoveredStates ?? allStates.filter((s) => (countByState.get(s) ?? 0) === 0)
  const totalDistributed = stats?.totalDistributed ?? (stats?.byState ?? []).reduce((sum, b) => sum + b.count, 0)
  const openDistributions = stats?.openDistributions ?? 0
  const distributedByMe = stats?.distributedByMe30d ?? 0

  return (
    <div className="space-y-5">
      {/* Top toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[13.5px] text-[#55605A]">
          Distribute approved questions to one or more Indian states.
        </p>
        <button
          type="button"
          onClick={load}
          disabled={loading}
          className="inline-flex h-9 items-center gap-2 rounded-[10px] border border-[#DCE4DD] bg-white px-3.5 text-[13px] font-semibold text-[#14201A] transition-colors hover:bg-[#F1F5EE] disabled:opacity-50"
        >
          <RefreshCw className={cn('h-3.5 w-3.5 text-[#55605A]', loading && 'animate-spin')} />
          Refresh
        </button>
      </div>

      {/* 4 KPI cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-[14px] border border-[#DCE4DD] bg-white px-5 py-4">
          <p className="text-[13px] text-[#55605A]">States covered</p>
          <p className="font-heading mt-1.5 text-[28px] font-bold leading-tight text-[#14201A] tabular-nums">
            {coveredCount} / {totalStates}
          </p>
          <p className="mt-1.5 text-[12px] text-[#6B746E]">
            {coveredCount} of {totalStates} states have at least one distribution
          </p>
        </div>

        <div className="rounded-[14px] border border-[#DCE4DD] bg-white px-5 py-4">
          <p className="text-[13px] text-[#55605A]">Open distributions</p>
          <p className="font-heading mt-1.5 text-[28px] font-bold leading-tight text-[#14201A] tabular-nums">
            {formatNumber(openDistributions)}
          </p>
          <p className="mt-1.5 text-[12px] text-[#6B746E]">approved, not yet distributed</p>
        </div>

        <div className="rounded-[14px] border border-[#DCE4DD] bg-white px-5 py-4">
          <p className="text-[13px] text-[#55605A]">Question-state rows</p>
          <p className="font-heading mt-1.5 text-[28px] font-bold leading-tight text-[#14201A] tabular-nums">
            {formatNumber(totalDistributed)}
          </p>
          <p className="mt-1.5 text-[12px] text-[#6B746E]">total distributed</p>
        </div>

        <div className="rounded-[14px] border border-[#DCE4DD] bg-white px-5 py-4">
          <p className="text-[13px] text-[#55605A]">Distributed by you (30d)</p>
          <p className="font-heading mt-1.5 text-[28px] font-bold leading-tight text-[#14201A] tabular-nums">
            {formatNumber(distributedByMe)}
          </p>
          <p className="mt-1.5 text-[12px] text-[#6B746E]">
            {stats?.avgTimeToDistributeHours != null
              ? `avg ${stats.avgTimeToDistributeHours}h to distribute`
              : 'last 30 days'}
          </p>
        </div>
      </div>

      {/* Main content: State coverage grid + Right column */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
        {/* State coverage heatmap grid */}
        <div className="rounded-[14px] border border-[#DCE4DD] bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-heading text-[16px] font-bold text-[#14201A]">State coverage</h3>
            <span className="text-[12px] text-[#6B746E]">Questions distributed per state or UT</span>
          </div>

          <div className="mt-3 mb-4 flex flex-wrap items-center gap-4 text-[12px] text-[#3F4943]">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-[3px] bg-[#ECEAE2] border border-[#DCD9CE]" /> 0
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-[3px] bg-[#CFE3FB]" /> 1–49
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-[3px] bg-[#7CB5EC]" /> 50–149
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-[3px] bg-[#1E6CCB]" /> 150–299
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-[3px] bg-[#0B3C7D]" /> 300+
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6">
            {allStates.map((state) => {
              const count = countByState.get(state) ?? 0
              const tone = tileTone(count)
              return (
                <button
                  key={state}
                  type="button"
                  onClick={() => navigate(`/distributions?tab=all&state=${encodeURIComponent(state)}`)}
                  className={cn(
                    'flex min-h-[76px] flex-col justify-between rounded-[10px] p-2.5 text-left transition-transform hover:scale-[1.015] focus:outline-none focus:ring-2 focus:ring-[#00552F]',
                    tone.bg,
                  )}
                >
                  <span className={cn('text-[11.5px] font-semibold leading-[1.25]', tone.text)}>
                    {state}
                  </span>
                  <span className={cn('text-[12px] font-bold leading-none tabular-nums mt-2', tone.sub)}>
                    {count > 0 ? formatNumber(count) : 'None yet'}
                  </span>
                </button>
              )
            })}
          </div>
        </div>

        {/* Right rail: Quick actions + Not yet covered */}
        <div className="space-y-4">
          <div className="rounded-[14px] border border-[#DCE4DD] bg-white p-5">
            <h3 className="font-heading text-[16px] font-bold text-[#14201A] mb-3.5">Quick actions</h3>
            <div className="space-y-2.5">
              <Link
                to="/distributions"
                className="flex items-center justify-between gap-3 rounded-[12px] border border-[#E6EBE5] px-3.5 py-3 transition-colors hover:bg-[#F8F7F2]"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-[#E5F2EA] text-[#00552F]">
                    <Send className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-[13.5px] font-semibold text-[#14201A]">Open approved queue</p>
                    <p className="truncate text-[12px] text-[#6B746E]">
                      {formatNumber(openDistributions)} approved questions waiting
                    </p>
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-[#8B958F]" />
              </Link>

              <Link
                to="/distributions"
                className="flex items-center justify-between gap-3 rounded-[12px] border border-[#E6EBE5] px-3.5 py-3 transition-colors hover:bg-[#F8F7F2]"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-[#E5F2EA] text-[#00552F]">
                    <MapIcon className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-[13.5px] font-semibold text-[#14201A]">Assign states</p>
                    <p className="truncate text-[12px] text-[#6B746E]">Pick questions, then states</p>
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-[#8B958F]" />
              </Link>

              <Link
                to="/distributions?tab=all"
                className="flex items-center justify-between gap-3 rounded-[12px] border border-[#E6EBE5] px-3.5 py-3 transition-colors hover:bg-[#F8F7F2]"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-[#E5F2EA] text-[#00552F]">
                    <ListChecks className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-[13.5px] font-semibold text-[#14201A]">View distributions</p>
                    <p className="truncate text-[12px] text-[#6B746E]">Filter by state or type</p>
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-[#8B958F]" />
              </Link>
            </div>
          </div>

          <div className="rounded-[14px] border border-[#DCE4DD] bg-white p-5">
            <div className="flex items-center justify-between gap-2 mb-3.5">
              <h3 className="font-heading text-[16px] font-bold text-[#14201A]">Not yet covered</h3>
              <span className="text-[12px] text-[#6B746E]">{uncoveredStates.length} states and UTs</span>
            </div>
            {uncoveredStates.length === 0 ? (
              <p className="py-4 text-center text-[13px] text-[#00552F] font-medium">
                All states and UTs have coverage!
              </p>
            ) : (
              <div className="divide-y divide-[#EEF1EC] max-h-[300px] overflow-y-auto">
                {uncoveredStates.slice(0, 8).map((state) => (
                  <div key={state} className="flex items-center justify-between py-2.5 text-[13px]">
                    <span className="truncate font-medium text-[#14201A]">{state}</span>
                    <span className="shrink-0 text-[12px] text-[#6B746E]">No distributions</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

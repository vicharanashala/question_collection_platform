import { useState, useEffect, useCallback, useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import { distributor, getErrorMessage } from '@/services/api'
import { useAuth } from '@/stores/AuthContext'
import { isDistributor } from '@/config/roles'
import { useDebouncedValue } from '@/hooks/ui/useDebouncedValue'
import {
  StatusPill,
  TagPill,
  InlineSelectPill,
  AdminPagination,
  relativeTimeShort,
  languageName,
} from '@/components/admin/AdminUi'
import { AssignStatesDialog } from '@/features/distributions/components/AssignStatesDialog'
import { cn, formatNumber } from '@/lib/utils'
import { Search, Check, Send, RefreshCw, ArrowUp } from 'lucide-react'
import { toast } from 'sonner'
import type { DistributorStats, FinalQuestion, Question } from '@/types'

const QUICK_STATES = [
  'Maharashtra',
  'Madhya Pradesh',
  'Karnataka',
  'Punjab',
  'Andhra Pradesh',
  'Tamil Nadu',
  'Gujarat',
  'Bihar',
  'Uttar Pradesh',
  'West Bengal',
]

function formatDomain(domain?: string): string {
  if (!domain) return '—'
  return domain.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
}

function shortDateTime(iso?: string | null): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) + ', ' +
    d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false })
}

export function DistributionsPage() {
  const { user } = useAuth()
  const canAssign = isDistributor(user)
  const [searchParams, setSearchParams] = useSearchParams()
  const showAllDistributions = !canAssign || searchParams.get('tab') === 'all'
  const initialStateFilter = searchParams.get('state') || ''

  const [stats, setStats] = useState<DistributorStats | null>(null)
  const [indianStates, setIndianStates] = useState<string[]>([])
  const [queue, setQueue] = useState<Question[]>([])
  const [queueTotal, setQueueTotal] = useState(0)
  const [distributions, setDistributions] = useState<FinalQuestion[]>([])
  const [distTotal, setDistTotal] = useState(0)
  const [recentDistributions, setRecentDistributions] = useState<FinalQuestion[]>([])
  const [loading, setLoading] = useState(true)

  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [cropFilter, setCropFilter] = useState('')
  const [stateFilter, setStateFilter] = useState(initialStateFilter)
  const [typeFilter, setTypeFilter] = useState<'' | 'original' | 'distributed'>('')
  const [selectedQuestionIds, setSelectedQuestionIds] = useState<Set<string>>(new Set())
  const [selectedStates, setSelectedStates] = useState<Set<string>>(new Set(['Maharashtra']))
  const [assigning, setAssigning] = useState(false)
  const [dialogOpen, setDialogOpen] = useState(false)

  const limit = showAllDistributions ? 7 : 6
  const debouncedSearch = useDebouncedValue(search, 300)

  useEffect(() => {
    setStateFilter(searchParams.get('state') || '')
    setPage(1)
  }, [searchParams])

  const loadMeta = useCallback(() => {
    distributor.getStats().then(setStats).catch(() => { /* ignore */ })
    distributor.listIndianStates().then((r) => setIndianStates(r.states ?? [])).catch(() => { /* ignore */ })
    distributor
      .listDistributions({ page: 1, limit: 6 })
      .then((res) => {
        setRecentDistributions(res.items)
        if (!showAllDistributions) setDistTotal(res.total)
      })
      .catch(() => { /* ignore */ })
  }, [showAllDistributions])

  const loadData = useCallback(() => {
    setLoading(true)
    if (showAllDistributions) {
      distributor
        .listDistributions({
          page,
          limit,
          search: debouncedSearch || undefined,
          distributionState: stateFilter || undefined,
          questionType: typeFilter || undefined,
        })
        .then((res) => {
          setDistributions(res.items)
          setDistTotal(res.total)
        })
        .catch((e) => toast.error(getErrorMessage(e, 'Failed to load distributions')))
        .finally(() => setLoading(false))
      return
    }

    distributor
      .listApprovedQuestions({
        page,
        limit,
        search: debouncedSearch || undefined,
      })
      .then((res) => {
        const items = res.items as Question[]
        setQueue(cropFilter ? items.filter((q) => q.cropType === cropFilter) : items)
        setQueueTotal(res.total)
      })
      .catch((e) => toast.error(getErrorMessage(e, 'Failed to load approved queue')))
      .finally(() => setLoading(false))
  }, [showAllDistributions, page, limit, debouncedSearch, stateFilter, typeFilter, cropFilter])

  useEffect(() => {
    loadMeta()
  }, [loadMeta])

  useEffect(() => {
    loadData()
  }, [loadData])

  const cropOptions = useMemo(() => {
    const unique = [...new Set(queue.map((q) => q.cropType).filter(Boolean))]
    return [{ value: '', label: 'All' }, ...unique.map((c) => ({ value: c, label: formatDomain(c) }))]
  }, [queue])

  const toggleQuestion = (id: string) => {
    setSelectedQuestionIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const toggleState = (state: string) => {
    setSelectedStates((prev) => {
      const next = new Set(prev)
      if (next.has(state)) next.delete(state)
      else next.add(state)
      return next
    })
  }

  const selectAllStates = () => {
    const list = indianStates.length > 0 ? indianStates : QUICK_STATES
    if (selectedStates.size === list.length) setSelectedStates(new Set())
    else setSelectedStates(new Set(list))
  }

  const handleDistribute = async () => {
    if (!canAssign || selectedQuestionIds.size === 0 || selectedStates.size === 0) return
    setAssigning(true)
    const statesArr = [...selectedStates]
    let success = 0
    try {
      for (const qId of selectedQuestionIds) {
        await distributor.assignStates(qId, { states: statesArr })
        success += 1
      }
      toast.success(
        `Distributed ${success} question${success === 1 ? '' : 's'} to ${statesArr.length} state${statesArr.length === 1 ? '' : 's'}`,
      )
      setSelectedQuestionIds(new Set())
      loadMeta()
      loadData()
    } catch (e) {
      toast.error(getErrorMessage(e, 'Distribution failed'))
    } finally {
      setAssigning(false)
    }
  }

  const selectedQuestions = queue.filter((q) => selectedQuestionIds.has(q.id))
  const stateChips = indianStates.length > 0
    ? QUICK_STATES.filter((s) => indianStates.includes(s))
    : QUICK_STATES
  const statesReached = stats?.byState?.filter((s) => s.count > 0).length ?? 0
  const distributedTotal = stats?.totalDistributed ?? stats?.byState?.reduce((sum, s) => sum + s.count, 0) ?? distTotal
  const totalStates = stats?.indianStatesTotal || indianStates.length || 36
  const openCount = stats?.openDistributions ?? queueTotal
  const avgDistLabel = stats?.avgTimeToDistributeHours != null
    ? stats.avgTimeToDistributeHours >= 24
      ? `${(stats.avgTimeToDistributeHours / 24).toFixed(1)} days`
      : `${stats.avgTimeToDistributeHours}h`
    : '—'
  const totalPages = Math.max(1, Math.ceil((showAllDistributions ? distTotal : queueTotal) / limit))

  // ── 04 Distributions view (Distributor `?tab=all` or Admin read-only) ─────
  if (showAllDistributions) {
    return (
      <div className="space-y-5">
        {/* 4 KPI cards */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-[14px] border border-[#DCE4DD] bg-white px-5 py-4">
            <p className="text-[13px] text-[#55605A]">Question-state rows</p>
            <p className="font-heading mt-1.5 text-[28px] font-bold text-[#14201A] tabular-nums">
              {formatNumber(distributedTotal)}
            </p>
            <p className="mt-1.5 text-[12px] text-[#6B746E]">total distributed</p>
          </div>

          <div className="rounded-[14px] border border-[#DCE4DD] bg-white px-5 py-4">
            <p className="text-[13px] text-[#55605A]">Distributed (30d)</p>
            <p className="font-heading mt-1.5 text-[28px] font-bold text-[#14201A] tabular-nums">
              {formatNumber(stats?.distributedThisMonth ?? 0)}
            </p>
            <p className="mt-1.5 inline-flex items-center gap-0.5 text-[12px] font-semibold text-[#00552F]">
              <ArrowUp className="h-3 w-3" /> Active
            </p>
          </div>

          <div className="rounded-[14px] border border-[#DCE4DD] bg-white px-5 py-4">
            <p className="text-[13px] text-[#55605A]">States covered</p>
            <p className="font-heading mt-1.5 text-[28px] font-bold text-[#14201A] tabular-nums">
              {statesReached} / {totalStates}
            </p>
            <p className="mt-1.5 text-[12px] text-[#6B746E]">
              {Math.max(0, totalStates - statesReached)} remaining
            </p>
          </div>

          <div className="rounded-[14px] border border-[#DCE4DD] bg-white px-5 py-4">
            <p className="text-[13px] text-[#55605A]">Last distribution</p>
            <p className="font-heading mt-1.5 text-[28px] font-bold text-[#14201A] tabular-nums">
              {stats?.lastDistributedAt ? relativeTimeShort(stats.lastDistributedAt) : '—'}
            </p>
            <p className="mt-1.5 text-[12px] text-[#6B746E]">
              {stats?.lastDistributedByName ? `by ${stats.lastDistributedByName}` : 'No distributions yet'}
            </p>
          </div>
        </div>

        {/* Table card */}
        <div className="overflow-hidden rounded-[14px] border border-[#DCE4DD] bg-white">
          <div className="flex flex-wrap items-center gap-2.5 px-5 py-4">
            <div className="relative w-full min-w-[200px] sm:w-[260px]">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B746E]" />
              <input
                type="search"
                value={search}
                onChange={(e) => { setSearch(e.target.value); setPage(1) }}
                placeholder="Search distributions..."
                className="h-9 w-full rounded-[10px] border border-[#DCE4DD] bg-white pl-9 pr-3 text-[13px] text-[#14201A] placeholder:text-[#8B958F] focus:border-[#00552F] focus:outline-none focus:ring-1 focus:ring-[#00552F]"
              />
            </div>

            <InlineSelectPill
              prefix="State"
              value={stateFilter}
              onChange={(v) => {
                setStateFilter(v)
                setPage(1)
                const next = new URLSearchParams(searchParams)
                if (v) next.set('state', v)
                else next.delete('state')
                setSearchParams(next, { replace: true })
              }}
              options={[
                { value: '', label: 'All States' },
                ...indianStates.map((s) => ({ value: s, label: s })),
              ]}
              ariaLabel="Filter by state"
            />

            <InlineSelectPill
              prefix="Type"
              value={typeFilter}
              onChange={(v) => { setTypeFilter(v as '' | 'original' | 'distributed'); setPage(1) }}
              options={[
                { value: '', label: 'All Questions' },
                { value: 'distributed', label: 'Distributed' },
                { value: 'original', label: 'Original' },
              ]}
              ariaLabel="Filter by type"
            />

            <button
              type="button"
              onClick={() => { loadMeta(); loadData() }}
              className="ml-auto inline-flex h-9 items-center gap-2 rounded-[10px] border border-[#DCE4DD] bg-white px-3.5 text-[13px] font-semibold text-[#14201A] hover:bg-[#F1F5EE]"
            >
              <RefreshCw className={cn('h-3.5 w-3.5 text-[#55605A]', loading && 'animate-spin')} />
              Refresh
            </button>
          </div>

          <div className="overflow-x-auto border-t border-[#EEF1EC]">
            <table className="w-full border-collapse text-[13.5px]">
              <thead>
                <tr className="border-b border-[#E6EBE5]">
                  <th className="px-5 py-3 text-left text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6B746E]">Question</th>
                  <th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6B746E]">State</th>
                  <th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6B746E]">Distributor</th>
                  <th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6B746E]">Distributed</th>
                  <th className="px-5 py-3 text-right text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6B746E]">Type</th>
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
                ) : distributions.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-5 py-12 text-center text-[#6B746E]">
                      No distributions match your filters.
                    </td>
                  </tr>
                ) : (
                  distributions.map((row) => (
                    <tr key={row.id} className="transition-colors hover:bg-[#FAFBF9]">
                      <td className="max-w-[360px] px-5 py-3.5 text-[#14201A]">
                        <p className="line-clamp-2 font-medium leading-snug">{row.questionText}</p>
                        {row.notes && (
                          <p className="mt-0.5 truncate text-[12px] text-[#6B746E]">Note: {row.notes}</p>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <TagPill>{row.distributionState || 'All states'}</TagPill>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-[#3F4943]">
                        {row.distributor?.name || 'Distributor'}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-[12.5px] text-[#55605A]">
                        {shortDateTime(row.createdAt)}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        {row.isReference || !row.distributionState ? (
                          <StatusPill variant="neutral" label="Original" />
                        ) : (
                          <StatusPill variant="approved" label="Distributed" />
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <AdminPagination
            page={page}
            totalPages={totalPages}
            total={distTotal}
            limit={limit}
            onPageChange={setPage}
          />
        </div>
      </div>
    )
  }

  // ── 02 Approved queue view (Distributor default) ──────────────────────────
  return (
    <div className="space-y-5">
      {/* 4 KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-[14px] border border-[#DCE4DD] bg-white px-5 py-4">
          <p className="text-[13px] text-[#55605A]">Approved, not distributed</p>
          <p className="font-heading mt-1.5 text-[28px] font-bold text-[#14201A] tabular-nums">
            {formatNumber(openCount)}
          </p>
        </div>
        <div className="rounded-[14px] border border-[#DCE4DD] bg-white px-5 py-4">
          <p className="text-[13px] text-[#55605A]">Distributed this month</p>
          <p className="font-heading mt-1.5 text-[28px] font-bold text-[#14201A] tabular-nums">
            {formatNumber(stats?.distributedThisMonth ?? distributedTotal)}
          </p>
          <p className="mt-1.5 inline-flex items-center gap-0.5 text-[12px] font-semibold text-[#00552F]">
            <ArrowUp className="h-3 w-3" /> Active
          </p>
        </div>
        <div className="rounded-[14px] border border-[#DCE4DD] bg-white px-5 py-4">
          <p className="text-[13px] text-[#55605A]">States reached</p>
          <p className="font-heading mt-1.5 text-[28px] font-bold text-[#14201A] tabular-nums">
            {statesReached} / {totalStates}
          </p>
        </div>
        <div className="rounded-[14px] border border-[#DCE4DD] bg-white px-5 py-4">
          <p className="text-[13px] text-[#55605A]">Avg time to distribute</p>
          <p className="font-heading mt-1.5 text-[28px] font-bold text-[#14201A] tabular-nums">
            {avgDistLabel}
          </p>
        </div>
      </div>

      {/* Main 2-column Split */}
      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_328px]">
        <div className="overflow-hidden rounded-[14px] border border-[#DCE4DD] bg-white">
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
            <h3 className="font-heading text-[16px] font-bold text-[#14201A]">Approved queue</h3>
            <div className="flex items-center gap-2.5">
              <div className="relative w-full min-w-[180px] sm:w-[220px]">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B746E]" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => { setSearch(e.target.value); setPage(1) }}
                  placeholder="Search questions"
                  className="h-9 w-full rounded-[10px] border border-[#DCE4DD] bg-white pl-9 pr-3 text-[13px] text-[#14201A] placeholder:text-[#8B958F] focus:border-[#00552F] focus:outline-none focus:ring-1 focus:ring-[#00552F]"
                />
              </div>
              <InlineSelectPill
                prefix="Crop"
                value={cropFilter}
                onChange={(v) => { setCropFilter(v); setPage(1) }}
                options={cropOptions}
                ariaLabel="Filter by crop"
              />
            </div>
          </div>

          <div className="overflow-x-auto border-t border-[#EEF1EC]">
            <table className="w-full border-collapse text-[13.5px]">
              <thead>
                <tr className="border-b border-[#E6EBE5]">
                  <th className="w-10 px-4 py-2.5" />
                  <th className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6B746E]">Question</th>
                  <th className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6B746E]">Crop</th>
                  <th className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6B746E]">Domain</th>
                  <th className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6B746E]">Language</th>
                  <th className="px-4 py-2.5 text-right text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6B746E]">Approved</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF1EC]">
                {loading ? (
                  Array.from({ length: limit }).map((_, i) => (
                    <tr key={i}>
                      {Array.from({ length: 6 }).map((__, j) => (
                        <td key={j} className="px-4 py-4">
                          <div className="h-4 w-20 animate-pulse rounded bg-[#EDF1EB]" />
                        </td>
                      ))}
                    </tr>
                  ))
                ) : queue.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-5 py-12 text-center text-[#6B746E]">
                      No approved questions awaiting distribution.
                    </td>
                  </tr>
                ) : (
                  queue.map((q) => {
                    const checked = selectedQuestionIds.has(q.id)
                    return (
                      <tr
                        key={q.id}
                        onClick={() => toggleQuestion(q.id)}
                        className={cn(
                          'cursor-pointer transition-colors hover:bg-[#FAFBF9]',
                          checked && 'bg-[#F2F7F3]',
                        )}
                      >
                        <td className="px-4 py-3.5 text-center" onClick={(e) => e.stopPropagation()}>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleQuestion(q.id)}
                            className="h-4 w-4 rounded border-[#C4D6CA] accent-[#00552F]"
                          />
                        </td>
                        <td className="max-w-[300px] px-4 py-3.5 text-[#14201A]">
                          <p className="line-clamp-2 leading-snug">{q.questionText}</p>
                        </td>
                        <td className="px-4 py-3.5">
                          <TagPill className="capitalize">{q.cropType || 'General'}</TagPill>
                        </td>
                        <td className="px-4 py-3.5">
                          <TagPill>{formatDomain(q.domains?.[0])}</TagPill>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 text-[#3F4943]">
                          {languageName(q.language)}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 text-right text-[12.5px] text-[#55605A]">
                          {relativeTimeShort(q.reviewedAt || q.submittedAt)}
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
            total={queueTotal}
            limit={limit}
            onPageChange={setPage}
          />
        </div>

        {/* Right Column: Assign states + Recent distributions */}
        <div className="space-y-4">
          <div className="rounded-[16px] border-[1.5px] border-[#00552F] bg-white p-5">
            <h3 className="font-heading text-[16px] font-bold text-[#14201A]">Assign states</h3>
            <p className="mt-1 text-[12.5px] text-[#55605A]">
              {selectedQuestionIds.size} question{selectedQuestionIds.size === 1 ? '' : 's'} selected. Send them to one or more Indian states.
            </p>

            <div className="mt-4 flex flex-wrap gap-2">
              {stateChips.map((state) => {
                const active = selectedStates.has(state)
                return (
                  <button
                    key={state}
                    type="button"
                    onClick={() => toggleState(state)}
                    className={cn(
                      'inline-flex items-center gap-1 rounded-full border px-3 py-1 text-[12px] font-medium transition-colors',
                      active
                        ? 'border-[#00552F] bg-[#E6F4EC] text-[#00552F] font-semibold'
                        : 'border-[#DCE4DD] bg-white text-[#3F4943] hover:bg-[#F1F5EE]',
                    )}
                  >
                    {active && <Check className="h-3 w-3" />}
                    {state}
                  </button>
                )
              })}
            </div>

            <div className="mt-3 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={selectAllStates}
                className="text-[12.5px] font-semibold text-[#00552F] hover:underline"
              >
                {selectedStates.size === (indianStates.length || QUICK_STATES.length)
                  ? 'Clear state selection'
                  : `Select all ${indianStates.length || 36} states and UTs`}
              </button>
              <button
                type="button"
                disabled={selectedQuestionIds.size === 0}
                onClick={() => setDialogOpen(true)}
                className="text-[12.5px] font-semibold text-[#55605A] hover:text-[#14201A] disabled:opacity-40"
              >
                All 36 modal
              </button>
            </div>

            <button
              type="button"
              onClick={handleDistribute}
              disabled={assigning || selectedQuestionIds.size === 0 || selectedStates.size === 0}
              className="mt-4 flex h-10 w-full items-center justify-center gap-2 rounded-[10px] bg-[#00552F] text-[13.5px] font-semibold text-white transition-colors hover:bg-[#004425] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Send className="h-4 w-4" />
              {assigning
                ? 'Distributing…'
                : `Distribute ${selectedQuestionIds.size} question${selectedQuestionIds.size === 1 ? '' : 's'} to ${selectedStates.size} state${selectedStates.size === 1 ? '' : 's'}`}
            </button>
          </div>

          <div className="rounded-[16px] border border-[#DCE4DD] bg-white p-5">
            <h3 className="font-heading text-[15px] font-bold text-[#14201A] mb-3.5">
              Recent distributions
            </h3>
            {recentDistributions.length === 0 ? (
              <p className="py-4 text-center text-[13px] text-[#6B746E]">No recent distributions yet.</p>
            ) : (
              <div className="divide-y divide-[#EEF1EC]">
                {recentDistributions.slice(0, 4).map((d) => (
                  <div key={d.id} className="flex items-start justify-between gap-2 py-2.5 first:pt-0 last:pb-0">
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-semibold text-[#14201A]">
                        {d.distributionState || d.state || 'All states'}
                      </p>
                      <p className="truncate text-[11.5px] text-[#6B746E]">
                        {d.distributor?.name || 'Distributor'} · {relativeTimeShort(d.createdAt)}
                      </p>
                    </div>
                    <StatusPill variant="approved" label="Distributed" className="text-[11px]" />
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {dialogOpen && selectedQuestions.length > 0 && (
        <AssignStatesDialog
          questions={selectedQuestions}
          onClose={() => setDialogOpen(false)}
          onDone={() => {
            setDialogOpen(false)
            setSelectedQuestionIds(new Set())
            loadMeta()
            loadData()
          }}
        />
      )}
    </div>
  )
}

export default DistributionsPage

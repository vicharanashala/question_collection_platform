import { useState, useEffect, useCallback, useMemo } from 'react'
import { distributor, getErrorMessage } from '@/api/client'
import { useAuth } from '@/context/AuthContext'
import { isDistributor } from '@/lib/roles'
import { useDebouncedValue } from '@/hooks/useDebouncedValue'
import {
  StatusPill,
  TagPill,
  InlineSelectPill,
  AdminPagination,
  relativeTimeShort,
  languageName,
} from '@/components/admin/AdminUi'
import { cn, formatNumber } from '@/lib/utils'
import { Search, Check, Send, ArrowUp } from 'lucide-react'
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

export function DistributionsPage() {
  const { user } = useAuth()
  const canAssign = isDistributor(user)

  const [stats, setStats] = useState<DistributorStats | null>(null)
  const [indianStates, setIndianStates] = useState<string[]>([])
  const [queue, setQueue] = useState<Question[]>([])
  const [queueTotal, setQueueTotal] = useState(0)
  const [recentDistributions, setRecentDistributions] = useState<FinalQuestion[]>([])
  const [distTotal, setDistTotal] = useState(0)
  const [loading, setLoading] = useState(true)

  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [cropFilter, setCropFilter] = useState('')
  const [selectedQuestionIds, setSelectedQuestionIds] = useState<Set<string>>(new Set())
  const [selectedStates, setSelectedStates] = useState<Set<string>>(new Set(['Maharashtra']))
  const [assigning, setAssigning] = useState(false)

  const limit = 6
  const debouncedSearch = useDebouncedValue(search, 300)

  const loadMeta = useCallback(() => {
    distributor.getStats().then(setStats).catch(() => { /* ignore */ })
    distributor.listIndianStates().then((r) => setIndianStates(r.states ?? [])).catch(() => { /* ignore */ })
    distributor
      .listDistributions({ page: 1, limit: 6 })
      .then((res) => {
        setRecentDistributions(res.items)
        setDistTotal(res.total)
      })
      .catch(() => { /* ignore */ })
  }, [])

  const loadQueue = useCallback(() => {
    setLoading(true)
    const req = canAssign
      ? distributor.listApprovedQuestions({
          page,
          limit,
          search: debouncedSearch || undefined,
        })
      : distributor
          .listDistributions({
            page,
            limit,
            search: debouncedSearch || undefined,
          })
          .then((res) => ({
            items: res.items.map((fq) => ({
              id: fq.id,
              userId: '',
              questionText: fq.questionText,
              status: 'moved_to_final' as const,
              domains: [],
              season: '',
              cropType: fq.state || 'All states',
              state: fq.state ?? '',
              district: '',
              block: null,
              village: null,
              language: 'en',
              mediaType: 'none',
              mediaUrls: null,
              duplicateFlag: false,
              submittedAt: fq.createdAt,
              reviewedAt: fq.createdAt,
              rejectionReason: null,
              approvalReason: null,
              heldReason: null,
              submissionLocation: {
                latitude: 0,
                longitude: 0,
                state: fq.state ?? '',
                district: '',
                block: '',
                village: '',
              },
            })),
            total: res.total,
            page: res.page,
            limit: res.limit,
            pages: res.pages,
          }))

    req
      .then((res) => {
        const items = res.items as Question[]
        setQueue(cropFilter ? items.filter((q) => q.cropType === cropFilter) : items)
        setQueueTotal(res.total)
      })
      .catch((e) => toast.error(getErrorMessage(e, 'Failed to load distributions')))
      .finally(() => setLoading(false))
  }, [canAssign, page, debouncedSearch, cropFilter])

  useEffect(() => {
    loadMeta()
  }, [loadMeta])

  useEffect(() => {
    loadQueue()
  }, [loadQueue])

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
      toast.success(`Distributed ${success} question${success === 1 ? '' : 's'} to ${statesArr.length} state${statesArr.length === 1 ? '' : 's'}`)
      setSelectedQuestionIds(new Set())
      loadMeta()
      loadQueue()
    } catch (e) {
      toast.error(getErrorMessage(e, 'Distribution failed'))
    } finally {
      setAssigning(false)
    }
  }

  const stateChips = indianStates.length > 0
    ? QUICK_STATES.filter((s) => indianStates.includes(s)).concat(
        indianStates.filter((s) => !QUICK_STATES.includes(s)).slice(0, 0),
      )
    : QUICK_STATES
  const statesReached = stats?.byState?.filter((s) => s.count > 0).length ?? 0
  const distributedTotal = stats?.byState?.reduce((sum, s) => sum + s.count, 0) ?? distTotal
  const totalStates = indianStates.length || 36
  const totalPages = Math.max(1, Math.ceil(queueTotal / limit))

  return (
    <div className="space-y-5">
      {/* 4 KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-[14px] border border-[#DCE4DD] bg-white px-5 py-4">
          <p className="text-[13px] text-[#55605A]">Approved, not distributed</p>
          <p className="font-heading mt-1.5 text-[28px] font-bold text-[#14201A] tabular-nums">
            {canAssign ? formatNumber(queueTotal) : '—'}
          </p>
        </div>
        <div className="rounded-[14px] border border-[#DCE4DD] bg-white px-5 py-4">
          <p className="text-[13px] text-[#55605A]">Distributed total</p>
          <p className="font-heading mt-1.5 text-[28px] font-bold text-[#14201A] tabular-nums">
            {formatNumber(distributedTotal)}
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
          <p className="text-[13px] text-[#55605A]">Recent batches</p>
          <p className="font-heading mt-1.5 text-[28px] font-bold text-[#14201A] tabular-nums">
            {formatNumber(distTotal)}
          </p>
        </div>
      </div>

      {/* Main 2-column Split */}
      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_328px]">
        {/* Left Card: Approved Queue / Distributed List */}
        <div className="overflow-hidden rounded-[14px] border border-[#DCE4DD] bg-white">
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
            <h3 className="font-heading text-[16px] font-bold text-[#14201A]">
              {canAssign ? 'Approved queue' : 'Distributed questions'}
            </h3>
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
              {canAssign && (
                <InlineSelectPill
                  prefix="Crop"
                  value={cropFilter}
                  onChange={(v) => { setCropFilter(v); setPage(1) }}
                  options={cropOptions}
                  ariaLabel="Filter by crop"
                />
              )}
            </div>
          </div>

          <div className="overflow-x-auto border-t border-[#EEF1EC]">
            <table className="w-full border-collapse text-[13.5px]">
              <thead>
                <tr className="border-b border-[#E6EBE5]">
                  {canAssign && <th className="w-10 px-4 py-2.5" />}
                  <th className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6B746E]">
                    Question
                  </th>
                  <th className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6B746E]">
                    {canAssign ? 'Crop' : 'State'}
                  </th>
                  <th className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6B746E]">
                    Domain
                  </th>
                  <th className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6B746E]">
                    Language
                  </th>
                  <th className="px-4 py-2.5 text-right text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6B746E]">
                    {canAssign ? 'Approved' : 'Added'}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF1EC]">
                {loading ? (
                  Array.from({ length: limit }).map((_, i) => (
                    <tr key={i}>
                      {Array.from({ length: canAssign ? 6 : 5 }).map((__, j) => (
                        <td key={j} className="px-4 py-4">
                          <div className="h-4 w-20 animate-pulse rounded bg-[#EDF1EB]" />
                        </td>
                      ))}
                    </tr>
                  ))
                ) : queue.length === 0 ? (
                  <tr>
                    <td colSpan={canAssign ? 6 : 5} className="px-5 py-12 text-center text-[#6B746E]">
                      {canAssign ? 'No approved questions awaiting distribution.' : 'No distributions recorded yet.'}
                    </td>
                  </tr>
                ) : (
                  queue.map((q) => {
                    const checked = selectedQuestionIds.has(q.id)
                    return (
                      <tr
                        key={q.id}
                        onClick={() => canAssign && toggleQuestion(q.id)}
                        className={cn(
                          'transition-colors',
                          canAssign && 'cursor-pointer hover:bg-[#FAFBF9]',
                          checked && 'bg-[#F2F7F3]',
                        )}
                      >
                        {canAssign && (
                          <td className="px-4 py-3.5 text-center" onClick={(e) => e.stopPropagation()}>
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleQuestion(q.id)}
                              className="h-4 w-4 rounded border-[#C4D6CA] accent-[#00552F]"
                            />
                          </td>
                        )}
                        <td className="max-w-[300px] px-4 py-3.5 text-[#14201A]">
                          <p className="line-clamp-2 leading-snug">{q.questionText}</p>
                        </td>
                        <td className="px-4 py-3.5">
                          <TagPill className="capitalize">{q.cropType || 'All states'}</TagPill>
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
          {/* Assign states card */}
          <div className="rounded-[16px] border-[1.5px] border-[#00552F] bg-white p-5">
            <h3 className="font-heading text-[16px] font-bold text-[#14201A]">Assign states</h3>
            <p className="mt-1 text-[12.5px] text-[#55605A]">
              {canAssign
                ? `${selectedQuestionIds.size} question${selectedQuestionIds.size === 1 ? '' : 's'} selected. Send them to one or more Indian states.`
                : 'Super admin and admin view is read-only. Sign in as a Distributor to assign states.'}
            </p>

            <div className="mt-4 flex flex-wrap gap-2">
              {stateChips.map((state) => {
                const active = selectedStates.has(state)
                return (
                  <button
                    key={state}
                    type="button"
                    disabled={!canAssign}
                    onClick={() => toggleState(state)}
                    className={cn(
                      'inline-flex items-center gap-1 rounded-full border px-3 py-1 text-[12px] font-medium transition-colors disabled:opacity-60',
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

            {canAssign && (
              <button
                type="button"
                onClick={selectAllStates}
                className="mt-3 text-[12.5px] font-semibold text-[#00552F] hover:underline"
              >
                {selectedStates.size === (indianStates.length || QUICK_STATES.length)
                  ? 'Clear state selection'
                  : `Select all ${indianStates.length || 36} states and UTs`}
              </button>
            )}

            <button
              type="button"
              onClick={handleDistribute}
              disabled={!canAssign || assigning || selectedQuestionIds.size === 0 || selectedStates.size === 0}
              className="mt-4 flex h-10 w-full items-center justify-center gap-2 rounded-[10px] bg-[#00552F] text-[13.5px] font-semibold text-white transition-colors hover:bg-[#004425] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Send className="h-4 w-4" />
              {assigning
                ? 'Distributing…'
                : `Distribute ${selectedQuestionIds.size} question${selectedQuestionIds.size === 1 ? '' : 's'} to ${selectedStates.size} state${selectedStates.size === 1 ? '' : 's'}`}
            </button>
          </div>

          {/* Recent distributions */}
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
                        {d.state || 'All states'}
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
    </div>
  )
}

export default DistributionsPage

import { useState, useEffect, useCallback } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { questionApi, getErrorMessage } from '@/services/api'
import { useDebouncedValue } from '@/hooks/ui/useDebouncedValue'
import {
  StatusPill,
  TagPill,
  InlineSelectPill,
  AdminPagination,
  relativeTimeShort,
  formatLocationShort,
  languageName,
  hasAudioMedia,
} from '@/components/admin/AdminUi'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/atoms/dropdown-menu'
import { ExportMenu } from '@/shared/components/ExportMenu'
import { StaffQuestionDetailDialog } from '@/features/questions/components/StaffQuestionDetailDialog'
import { QUESTION_EXPORT_COLUMNS } from '@/lib/questionExport'
import { cn, formatNumber } from '@/lib/utils'
import { Search, AudioLines, MoreHorizontal, X } from 'lucide-react'
import { toast } from 'sonner'
import type { Question } from '@/types'

type StatusTab = '' | 'pending' | 'approved' | 'held' | 'rejected' | 'duplicate'

const DATE_RANGE_OPTIONS = [
  { value: 'all', label: 'All time' },
  { value: '7', label: 'Last 7 days' },
  { value: '30', label: 'Last 30 days' },
  { value: '90', label: 'Last 90 days' },
]

function formatDomain(domain?: string): string {
  if (!domain) return '—'
  return domain.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
}

function questionStatusPill(q: Question) {
  if (q.duplicateFlag) return <StatusPill variant="duplicate" label="Duplicate" />
  if (q.status === 'approved' || q.status === 'moved_to_final') {
    return <StatusPill variant="approved" label="Approved" />
  }
  if (q.status === 'pending') return <StatusPill variant="pending" label="Pending review" />
  if (q.status === 'held') return <StatusPill variant="held" label="On hold" />
  if (q.status === 'rejected') return <StatusPill variant="rejected" label="Rejected" />
  return <StatusPill variant="neutral" label={q.status} />
}

function computeDateFrom(range: string): string | undefined {
  if (!range || range === 'all') return undefined
  const days = Number(range)
  if (!Number.isFinite(days) || days <= 0) return undefined
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString()
}

export function QuestionsPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const initialUserId = searchParams.get('userId') ?? ''

  const [questions, setQuestions] = useState<Question[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(false)

  const [statusTab, setStatusTab] = useState<StatusTab>('')
  const [search, setSearch] = useState('')
  const [cropFilter, setCropFilter] = useState('')
  const [domainFilter, setDomainFilter] = useState('')
  const [languageFilter, setLanguageFilter] = useState('')
  const [dateRange, setDateRange] = useState('30')
  const [userIdFilter, setUserIdFilter] = useState(initialUserId)

  const [counts, setCounts] = useState({
    all: 0,
    pending: 0,
    approved: 0,
    held: 0,
    rejected: 0,
    duplicate: 0,
  })
  const [filterOptions, setFilterOptions] = useState<{
    crops: string[]
    domains: string[]
    languages: string[]
  }>({ crops: [], domains: [], languages: [] })

  const [detailQuestion, setDetailQuestion] = useState<Question | null>(null)

  const limit = 7
  const debouncedSearch = useDebouncedValue(search, 350)

  useEffect(() => {
    questionApi
      .getFilterOptions()
      .then(setFilterOptions)
      .catch(() => { /* ignore */ })
  }, [])

  const baseFilterParams = useCallback(
    () => ({
      search: debouncedSearch || undefined,
      cropType: cropFilter || undefined,
      domains: domainFilter || undefined,
      language: languageFilter || undefined,
      fromDate: computeDateFrom(dateRange),
      userIds: userIdFilter || undefined,
    }),
    [debouncedSearch, cropFilter, domainFilter, languageFilter, dateRange, userIdFilter],
  )

  useEffect(() => {
    setPage(1)
  }, [debouncedSearch, statusTab, cropFilter, domainFilter, languageFilter, dateRange, userIdFilter])

  useEffect(() => {
    let cancelled = false
    questionApi
      .getStatusCounts(baseFilterParams())
      .then((res) => { if (!cancelled) setCounts(res) })
      .catch(() => { /* non-fatal */ })
    return () => { cancelled = true }
  }, [baseFilterParams])

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    questionApi
      .getQuestions({
        page,
        limit,
        status: statusTab || undefined,
        ...baseFilterParams(),
      })
      .then((res) => {
        if (!cancelled) {
          setQuestions(res.items as Question[])
          setTotal(res.total)
        }
      })
      .catch((e) => {
        if (!cancelled) toast.error(getErrorMessage(e, 'Failed to load questions'))
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => { cancelled = true }
  }, [page, statusTab, baseFilterParams])

  const totalPages = Math.max(1, Math.ceil(total / limit))

  const tabs: { key: StatusTab; label: string; count: number }[] = [
    { key: '', label: 'All', count: counts.all },
    { key: 'pending', label: 'Pending', count: counts.pending },
    { key: 'approved', label: 'Approved', count: counts.approved },
    { key: 'held', label: 'On hold', count: counts.held },
    { key: 'rejected', label: 'Rejected', count: counts.rejected },
    { key: 'duplicate', label: 'Duplicate', count: counts.duplicate },
  ]

  const clearUserFilter = () => {
    setUserIdFilter('')
    const next = new URLSearchParams(searchParams)
    next.delete('userId')
    setSearchParams(next)
  }

  return (
    <div className="space-y-4">
      {/* Segmented Status Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center rounded-[11px] bg-[#ECEBE3] p-1 gap-0.5">
          {tabs.map((tab) => (
            <button
              key={tab.key || 'all'}
              type="button"
              onClick={() => setStatusTab(tab.key)}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-[8px] px-3.5 py-1.5 text-[13px] transition-all',
                statusTab === tab.key
                  ? 'bg-white font-semibold text-[#14201A] shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                  : 'font-medium text-[#55605A] hover:text-[#14201A]',
              )}
            >
              <span>{tab.label}</span>
              <span
                className={cn(
                  'tabular-nums text-[12px]',
                  statusTab === tab.key ? 'font-bold text-[#14201A]' : 'font-normal text-[#6B746E]',
                )}
              >
                {formatNumber(tab.count)}
              </span>
            </button>
          ))}
        </div>

        {userIdFilter && (
          <button
            type="button"
            onClick={clearUserFilter}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#E6F4EC] px-3 py-1 text-[12px] font-semibold text-[#00552F]"
          >
            Filtered by user
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {/* Main Card */}
      <div className="overflow-hidden rounded-[14px] border border-[#DCE4DD] bg-white">
        {/* Toolbar */}
        <div className="flex flex-wrap items-center gap-2.5 px-5 py-4">
          <div className="relative w-full min-w-[200px] sm:w-[240px]">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B746E]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search question text..."
              className="h-9 w-full rounded-[10px] border border-[#DCE4DD] bg-white pl-9 pr-3 text-[13px] text-[#14201A] placeholder:text-[#8B958F] focus:border-[#00552F] focus:outline-none focus:ring-1 focus:ring-[#00552F]"
            />
          </div>

          <InlineSelectPill
            prefix="Crop"
            value={cropFilter}
            onChange={setCropFilter}
            ariaLabel="Filter by crop"
            options={[
              { value: '', label: 'All' },
              ...filterOptions.crops.map((c) => ({ value: c, label: formatDomain(c) })),
            ]}
          />

          <InlineSelectPill
            prefix="Domain"
            value={domainFilter}
            onChange={setDomainFilter}
            ariaLabel="Filter by domain"
            options={[
              { value: '', label: 'All' },
              ...filterOptions.domains.map((d) => ({ value: d, label: formatDomain(d) })),
            ]}
          />

          <InlineSelectPill
            prefix="Language"
            value={languageFilter}
            onChange={setLanguageFilter}
            ariaLabel="Filter by language"
            options={[
              { value: '', label: 'All' },
              ...filterOptions.languages.map((l) => ({ value: l, label: languageName(l) })),
            ]}
          />

          <InlineSelectPill
            prefix="Date"
            value={dateRange}
            onChange={setDateRange}
            ariaLabel="Filter by date range"
            options={DATE_RANGE_OPTIONS}
          />

          <div className="ml-auto">
            <ExportMenu
              name="questions"
              columns={QUESTION_EXPORT_COLUMNS}
              disabled={total === 0}
              fetchPage={(p, l) =>
                questionApi.getQuestions({
                  page: p,
                  limit: l,
                  status: statusTab || undefined,
                  ...baseFilterParams(),
                })
              }
            />
          </div>
        </div>

        {/* Table */}
        <div className="overflow-x-auto border-t border-[#EEF1EC]">
          <table className="w-full border-collapse text-[13.5px]">
            <thead>
              <tr className="border-b border-[#E6EBE5] bg-white">
                <th className="px-5 py-3 text-left text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6B746E]">
                  Question
                </th>
                <th className="whitespace-nowrap px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6B746E]">
                  Crop
                </th>
                <th className="whitespace-nowrap px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6B746E]">
                  Domain
                </th>
                <th className="whitespace-nowrap px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6B746E]">
                  Submitted by
                </th>
                <th className="whitespace-nowrap px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6B746E]">
                  Language
                </th>
                <th className="whitespace-nowrap px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6B746E]">
                  Status
                </th>
                <th className="whitespace-nowrap px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6B746E]">
                  Submitted
                </th>
                <th className="whitespace-nowrap px-5 py-3 text-right text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6B746E]">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF1EC]">
              {loading ? (
                Array.from({ length: limit }).map((_, idx) => (
                  <tr key={idx}>
                    {Array.from({ length: 8 }).map((__, col) => (
                      <td key={col} className="px-4 py-4">
                        <div className="h-4 w-20 animate-pulse rounded bg-[#EDF1EB]" />
                      </td>
                    ))}
                  </tr>
                ))
              ) : questions.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-5 py-14 text-center text-[13.5px] text-[#6B746E]">
                    No questions match your filters.
                  </td>
                </tr>
              ) : (
                questions.map((q) => {
                  const isVoice = hasAudioMedia(q)
                  const primaryDomain = q.domains?.[0]
                  const submitterName = q.user?.name ?? q.userName ?? q.userMobileNumber ?? '—'
                  return (
                    <tr
                      key={q.id}
                      onClick={() => setDetailQuestion(q)}
                      className="cursor-pointer transition-colors hover:bg-[#FAFBF9]"
                    >
                      <td className="max-w-[300px] px-5 py-4">
                        <p className="line-clamp-2 leading-snug text-[#14201A]">
                          {q.questionText}
                        </p>
                        {isVoice && (
                          <span className="mt-1 inline-flex items-center gap-1 text-[11.5px] font-medium text-[#6B746E]">
                            <AudioLines className="h-3 w-3" aria-hidden="true" />
                            Voice
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-4">
                        <TagPill className="capitalize">{q.cropType || '—'}</TagPill>
                      </td>
                      <td className="px-4 py-4">
                        <TagPill>{formatDomain(primaryDomain)}</TagPill>
                      </td>
                      <td className="px-4 py-4">
                        <p className="truncate font-medium text-[#14201A]">{submitterName}</p>
                        <p className="truncate text-[12px] text-[#6B746E]">
                          {formatLocationShort(q.district, q.state)}
                        </p>
                      </td>
                      <td className="whitespace-nowrap px-4 py-4 text-[#3F4943]">
                        {languageName(q.language)}
                      </td>
                      <td className="px-4 py-4">{questionStatusPill(q)}</td>
                      <td className="whitespace-nowrap px-4 py-4 text-[#3F4943]">
                        {relativeTimeShort(q.submittedAt)}
                      </td>
                      <td
                        className="px-5 py-4 text-right"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setDetailQuestion(q)}
                            className="inline-flex h-8 items-center rounded-lg border border-[#DCE4DD] bg-white px-3 text-[12.5px] font-semibold text-[#14201A] transition-colors hover:bg-[#F1F5EE]"
                          >
                            View
                          </button>
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <button
                                type="button"
                                aria-label="More actions"
                                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#DCE4DD] bg-white text-[#55605A] transition-colors hover:bg-[#F1F5EE] hover:text-[#14201A]"
                              >
                                <MoreHorizontal className="h-4 w-4" />
                              </button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-44">
                              <DropdownMenuItem onClick={() => setDetailQuestion(q)}>
                                View details
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                onClick={() => {
                                  navigator.clipboard.writeText(q.questionText)
                                  toast.success('Question copied')
                                }}
                              >
                                Copy question text
                              </DropdownMenuItem>
                              {q.userId && (
                                <DropdownMenuItem asChild>
                                  <Link to={`/users/${q.userId}`}>View submitter</Link>
                                </DropdownMenuItem>
                              )}
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>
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

      {detailQuestion && (
        <StaffQuestionDetailDialog
          key={detailQuestion.id}
          question={detailQuestion}
          onClose={() => setDetailQuestion(null)}
        />
      )}
    </div>
  )
}
